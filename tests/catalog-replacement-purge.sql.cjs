'use strict';
// Destructive replacement semantics are tested ONLY in isolated synthetic PostgreSQL.
// No operating database, provider, credentials or real business row is accessed.
// NODE_PATH=/workspace/work/deps/node_modules node tests/catalog-replacement-purge.sql.cjs
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { createCatalogManifestFixture, SQL: MANIFEST_SQL } = require('./catalog-manifest.sql.cjs');
const ROOT = path.resolve(__dirname, '..');
const FILE = 'scripts/purge-replaced-vehicle-catalog.sql';
const TEMPLATE = fs.readFileSync(path.join(ROOT, FILE), 'utf8');
const VERSION = 'bravi-20261210-v1';
const checks = [];
let db;
const q = (sql, args = []) => db.query(sql, args);
const scalar = async (sql, args = []) => Object.values((await q(sql, args)).rows[0])[0];
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
function instantiate({ version = VERSION, hash, count = 2 } = {}) {
  return TEMPLATE.replaceAll('{{VERIFIED_DATASET_VERSION}}', version)
    .replaceAll('{{VERIFIED_MANIFEST_SHA256}}', hash)
    .replaceAll('{{VERIFIED_ENTRY_COUNT}}', String(count));
}
async function runScript(sql) {
  try { return await db.exec(sql); }
  catch (error) { await db.exec('rollback'); throw error; }
}
async function reject(operation, codes, message) { await assert.rejects(operation, error => codes.includes(error.code) && (!message || error.message === message)); }
async function test(name, operation) {
  try { await operation(); checks.push({ name, passed: true }); console.log('PASS', name); }
  catch (error) { checks.push({ name, passed: false, code: error.code, message: error.message }); process.exitCode = 1; console.error('FAIL', name, { code: error.code, message: error.message, where: error.where, stack: error.stack }); }
}
async function operational() {
  return scalar(`select jsonb_build_object(
    'companies',(select jsonb_agg(to_jsonb(t) order by id) from public.zc_companies t),
    'members',(select jsonb_agg(to_jsonb(t) order by user_id,company_id) from public.zc_members t),
    'datasets',(select jsonb_agg(to_jsonb(t) order by company_id,owner_id,dataset) from public.zc_datasets t),
    'customers',(select jsonb_agg(to_jsonb(t) order by id) from public.zc_customers t),
    'accounting',(select jsonb_agg(to_jsonb(t) order by id) from public.zc_accounting t),
    'auth',(select jsonb_agg(to_jsonb(t) order by id) from auth.users t))`);
}
async function taxonomy() {
  return scalar(`select jsonb_build_object(
    'datasets',(select jsonb_agg(to_jsonb(t) order by dataset_version) from snote_catalog_private.datasets t),
    'entries',(select jsonb_agg(to_jsonb(t) order by dataset_version,ordinal) from snote_catalog_private.catalog_entries t),
    'active',(select jsonb_agg(to_jsonb(t)) from snote_catalog_private.active_dataset t),
    'legacy',(select jsonb_agg(to_jsonb(t) order by id) from snote_catalog_private.legacy_entries t),
    'legacyManifest',(select jsonb_agg(to_jsonb(t)) from snote_catalog_private.legacy_backup_manifest t),
    'publicChoices',(select jsonb_agg(to_jsonb(t) order by id) from public.zc_vehicle_taxonomy t),
    'custom',(select jsonb_agg(to_jsonb(t) order by id) from snote_catalog_private.custom_entries t))`);
}
async function boundaries() {
  return scalar(`select jsonb_build_object(
    'tables',(select jsonb_agg(jsonb_build_object('oid',c.oid,'schema',n.nspname,'name',c.relname,'owner',c.relowner,'acl',c.relacl,'rls',c.relrowsecurity,'force',c.relforcerowsecurity) order by c.oid)
      from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where c.relkind='r' and n.nspname in('public','auth','snote_catalog_private')),
    'schemas',(select jsonb_agg(jsonb_build_object('oid',oid,'owner',nspowner,'acl',nspacl) order by oid) from pg_catalog.pg_namespace where nspname in('public','auth','snote_catalog_private','snote_taxonomy_private')),
    'functions',(select jsonb_agg(jsonb_build_object('oid',p.oid,'owner',p.proowner,'acl',p.proacl,'definer',p.prosecdef,'config',p.proconfig,'definition',pg_get_functiondef(p.oid)) order by p.oid)
      from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname in('public','auth','snote_catalog_private','snote_taxonomy_private')),
    'triggers',(select jsonb_agg(jsonb_build_object('oid',t.oid,'table',t.tgrelid,'enabled',t.tgenabled::text,'definition',pg_get_triggerdef(t.oid)) order by t.oid)
      from pg_catalog.pg_trigger t join pg_catalog.pg_class c on c.oid=t.tgrelid join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname in('public','auth','snote_catalog_private')),
    'constraints',(select jsonb_agg(jsonb_build_object('oid',p.oid,'table',p.conrelid,'target',p.confrelid,'definition',pg_get_constraintdef(p.oid)) order by p.oid)
      from pg_catalog.pg_constraint p join pg_catalog.pg_namespace n on n.oid=p.connamespace where n.nspname in('public','auth','snote_catalog_private')),
    'policies',(select jsonb_agg(to_jsonb(t) order by schemaname,tablename,policyname) from pg_catalog.pg_policies t where schemaname in('public','auth','snote_catalog_private')))`);
}
async function unchangedFailure(sql, codes, message) {
  const rows=await taxonomy(), work=await operational(), meta=await boundaries();
  await reject(()=>runScript(sql),codes,message);
  assert.deepEqual(await taxonomy(),rows);assert.deepEqual(await operational(),work);assert.deepEqual(await boundaries(),meta);
}
function nativeRecord(number) {
  const values = ['M1','G1','MODEL'+number,null,null,null];
  const id='bravi-'+sha(JSON.stringify(values)).slice(0,24);
  return {manufacturer_code:values[0],manufacturer_value:'Synthetic manufacturer',model_group_code:values[1],model_group_value:'Synthetic model group',model_code:values[2],model_value:'Complete native model '+number,badge_group_code:null,badge_group_value:null,badge_code:null,badge_value:null,badge_detail_code:null,badge_detail_value:null,id,researchId:id};
}
function providerDocument(records, patch = {}) {
  return JSON.stringify({schemaVersion:1,catalogVersion:VERSION,provider:'bravi_encar_api',sourceUrl:'https://api2.bravi.co.kr/catalog-flat',counts:{records:records.length,byMarket:{KR:records.length}},selectionPolicy:{mode:'replace_legacy_catalog',allProviderRowsIncluded:true,legacyFallback:false},recordFilteringApplied:false,records,...patch})+'\n';
}
async function stage(raw, expectedCount = 2) {
  const hash=sha(raw);await q('insert into snote_catalog_private.datasets(dataset_version,manifest_sha256,expected_count,raw_document) values($1,$2,$3,$4)',[VERSION,hash,expectedCount,raw]);
  await q(`insert into snote_catalog_private.catalog_entries(dataset_version,research_id,ordinal,payload) select $1,r.payload->>'id',r.ordinal::integer,r.payload from jsonb_array_elements($2::jsonb->'records') with ordinality r(payload,ordinal)`,[VERSION,raw]);return hash;
}
async function manifest(actor) {
  await q("select set_config('request.jwt.claim.sub',$1,false)",[actor]);await db.exec('set role authenticated');
  try{return await scalar('select public.snote_vehicle_catalog_manifest()');}finally{await db.exec('reset role');}
}
async function main() {
  const fixture=await createCatalogManifestFixture();db=fixture.db;const {COMPANY,FOREIGN,DEALER,ADMIN,OTHER}=fixture.constants;
  try {
    await db.exec(MANIFEST_SQL);
    await db.exec(`create table auth.users(id uuid primary key,email text,private_metadata jsonb);
      create table public.zc_customers(id uuid primary key,company_id uuid references public.zc_companies(id),payload jsonb);
      create table public.zc_accounting(id uuid primary key,company_id uuid references public.zc_companies(id),amount bigint,memo text);`);
    await q('insert into auth.users values($1,$2,$3),($4,$5,$6)',[DEALER,'synthetic-dealer@example.invalid',JSON.stringify({private:'AUTH_SENTINEL'}),OTHER,'foreign@example.invalid',JSON.stringify({private:'FOREIGN_AUTH_SENTINEL'})]);
    await q('insert into public.zc_customers values($1,$2,$3),($4,$5,$6)',[crypto.randomUUID(),COMPANY,JSON.stringify({name:'SYNTHETIC_CUSTOMER_KEEP',phone:'01012345678'}),crypto.randomUUID(),FOREIGN,JSON.stringify({name:'FOREIGN_CUSTOMER_KEEP'})]);
    await q('insert into public.zc_accounting values($1,$2,$3,$4),($5,$6,$7,$8)',[crypto.randomUUID(),COMPANY,3500000,'SYNTHETIC_FINANCE_KEEP',crypto.randomUUID(),FOREIGN,8888888,'FOREIGN_FINANCE_KEEP']);
    const operationalBefore=await operational();
    await test('unchanged placeholders cannot execute and missing verified new data never deletes any old selection',async()=>{
      await unchangedFailure(TEMPLATE,['42601']);await unchangedFailure(instantiate({hash:'0'.repeat(64)}),['22023'],'CATALOG_PURGE_SOURCE_INVALID');
    });
    const records=[nativeRecord(1),nativeRecord(2)],raw=providerDocument(records),hash=await stage(raw),sql=instantiate({hash});
    await test('owner activation guard matches the existing real activation function body and grants',async()=>{
      assert.equal(await scalar("select md5(prosrc) from pg_proc where oid='snote_catalog_private.activate_dataset(text,text)'::regprocedure"),'0f3837384376391fdd22ade59330120e');
      for(const role of ['anon','authenticated','service_role'])assert.equal(await scalar("select has_function_privilege($1,'snote_catalog_private.activate_dataset(text,text)','EXECUTE')",[role]),false);
    });
    await test('wrong SHA, wrong declared count and old/new version confusion fail before deleting or activating anything',async()=>{
      await unchangedFailure(instantiate({hash:'f'.repeat(64)}),['22023']);await unchangedFailure(instantiate({hash,count:3}),['22023']);
      await unchangedFailure(instantiate({version:fixture.first.version,hash:fixture.first.sha,count:fixture.first.count}),['22023'],'CATALOG_PURGE_TARGET_INVALID');
      await unchangedFailure(instantiate({version:fixture.first.version,hash}),['22023'],'CATALOG_PURGE_TARGET_INVALID');await unchangedFailure(instantiate({hash:fixture.first.sha}),['22023']);
    });
    await test('a partial staged payload and mismatched byte count cannot pass the existing activate verification',async()=>{
      await q('delete from snote_catalog_private.catalog_entries where dataset_version=$1 and ordinal=2',[VERSION]);await unchangedFailure(sql,['22023']);await q('insert into snote_catalog_private.catalog_entries values($1,$2,2,$3)',[VERSION,records[1].id,JSON.stringify(records[1])]);
      await q('update snote_catalog_private.datasets set expected_count=3 where dataset_version=$1',[VERSION]);await unchangedFailure(instantiate({hash,count:3}),['22023']);await q('update snote_catalog_private.datasets set expected_count=2 where dataset_version=$1',[VERSION]);
      await q("update snote_catalog_private.datasets set raw_document=raw_document||' ' where dataset_version=$1",[VERSION]);await unchangedFailure(sql,['22023']);await q('update snote_catalog_private.datasets set raw_document=$2 where dataset_version=$1',[VERSION,raw]);
    });
    await test('provider flags must establish complete replacement rather than filtered or legacy fallback data',async()=>{
      for(const patch of [{provider:'old_provider'},{selectionPolicy:{mode:'replace_legacy_catalog',allProviderRowsIncluded:false,legacyFallback:false}},{selectionPolicy:{mode:'replace_legacy_catalog',allProviderRowsIncluded:true,legacyFallback:true}},{recordFilteringApplied:true}]){
        const wrongRaw=providerDocument(records,patch),wrongHash=sha(wrongRaw);await q('update snote_catalog_private.datasets set raw_document=$2,manifest_sha256=$3 where dataset_version=$1',[VERSION,wrongRaw,wrongHash]);await unchangedFailure(instantiate({hash:wrongHash}),['22023'],'CATALOG_PURGE_SOURCE_INVALID');
      }
      await q('update snote_catalog_private.datasets set raw_document=$2,manifest_sha256=$3 where dataset_version=$1',[VERSION,raw,hash]);
    });
    await test('client, foreign-company, forged administrator and service roles cannot execute the owner-only template',async()=>{
      for(const[role,actor]of[['authenticated',DEALER],['authenticated',ADMIN],['authenticated',OTHER],['anon',null],['service_role',OTHER]]){
        await q("select set_config('request.jwt.claim.sub',$1,false)",[actor||'']);await q("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({role:'admin',company_id:COMPANY,user_metadata:{role:'admin'}})]);await db.exec('set role '+role);
        try{await reject(()=>runScript(sql),['42501']);}finally{await db.exec('reset role');}
        assert.deepEqual(await operational(),operationalBefore);assert.equal((await taxonomy()).datasets.length,2);
      }
    });
    await test('unexpected operational foreign keys and delete triggers abort before their side effects can run',async()=>{
      const oldId=await scalar('select id from public.zc_vehicle_taxonomy limit 1');await db.exec('create table public.catalog_relation_probe(id integer primary key,choice_id uuid references public.zc_vehicle_taxonomy(id) on delete cascade)');await q('insert into public.catalog_relation_probe values(1,$1)',[oldId]);await unchangedFailure(sql,['55000'],'CATALOG_PURGE_RELATION_CHANGED');assert.equal(await scalar('select count(*)::int from public.catalog_relation_probe'),1);await db.exec('drop table public.catalog_relation_probe');
      await db.exec("create function public.catalog_trigger_probe() returns trigger language plpgsql as $$begin update public.zc_accounting set memo='MUST_NOT_CHANGE';return old;end$$;create trigger unexpected_catalog_delete after delete on public.zc_vehicle_taxonomy for each row execute function public.catalog_trigger_probe()");await unchangedFailure(sql,['55000'],'CATALOG_PURGE_TRIGGER_CHANGED');await db.exec('drop trigger unexpected_catalog_delete on public.zc_vehicle_taxonomy;drop function public.catalog_trigger_probe()');assert.deepEqual(await operational(),operationalBefore);
    });
    await test('an unreviewed activation function cannot be used as a privileged execution path',async()=>{
      const original=await scalar("select pg_get_functiondef('snote_catalog_private.activate_dataset(text,text)'::regprocedure)");await db.exec("create or replace function snote_catalog_private.activate_dataset(p_dataset_version text,p_manifest_sha256 text) returns jsonb language plpgsql security invoker set search_path='' as $$begin update public.zc_accounting set memo='MUST_NOT_CHANGE';return '{}'::jsonb;end$$");
      try{await unchangedFailure(sql,['55000'],'CATALOG_PURGE_ACTIVATOR_CHANGED');}finally{await db.exec(original);}assert.deepEqual(await operational(),operationalBefore);
    });
    await test('a failure after taxonomy deletions rolls back rows, new activation and all temporarily disabled trigger states',async()=>{
      const marker='  alter table snote_catalog_private.catalog_entries enable trigger catalog_entries_immutable;';assert.equal(sql.split(marker).length,2);
      const interrupted=sql.replace(marker,"  raise exception 'SYNTHETIC_PURGE_INTERRUPTED' using errcode='P0001';\n"+marker);await unchangedFailure(interrupted,['P0001'],'SYNTHETIC_PURGE_INTERRUPTED');
      assert.equal((await manifest(DEALER)).dataset_version,fixture.first.version);
    });
    const metadataBefore=await boundaries();
    await test('successful replacement keeps only complete verified new rows and removes every old classification source across companies',async()=>{
      await runScript(sql);const result=await taxonomy();assert.equal(result.datasets.length,1);assert.equal(result.datasets[0].dataset_version,VERSION);assert.equal(result.datasets[0].raw_document,raw);assert.equal(result.datasets[0].manifest_sha256,hash);assert.equal(result.entries.length,2);assert.deepEqual(result.entries.map(x=>x.payload),records);assert.equal(result.active[0].dataset_version,VERSION);
      for(const field of ['legacy','legacyManifest','publicChoices','custom'])assert.equal(result[field],null);assert(!JSON.stringify(result).includes('MUST_NOT_LEAK'));
      assert.deepEqual(await manifest(DEALER),{dataset_version:VERSION,manifest_sha256:hash,entry_count:2});assert.deepEqual(await manifest(OTHER),await manifest(DEALER));
      assert.deepEqual(await operational(),operationalBefore);assert.deepEqual(await boundaries(),metadataBefore);
    });
    await test('a second identical owner retry preserves new bytes/payloads, creates no duplicate and leaves operational data and all boundaries exact',async()=>{
      await runScript(sql);const result=await taxonomy();assert.equal(result.datasets.length,1);assert.equal(result.datasets[0].raw_document,raw);assert.equal(result.entries.length,2);assert.deepEqual(result.entries.map(x=>x.payload),records);assert.equal(result.active[0].dataset_version,VERSION);assert.deepEqual(await operational(),operationalBefore);assert.deepEqual(await boundaries(),metadataBefore);
      await reject(()=>q('delete from snote_catalog_private.catalog_entries where dataset_version=$1',[VERSION]),['55000']);await reject(()=>q('update snote_catalog_private.datasets set raw_document=$2 where dataset_version=$1',[VERSION,raw+' ']),['55000']);await reject(()=>db.exec('delete from snote_catalog_private.legacy_entries'),['55000']);
      assert.deepEqual(await manifest(DEALER),{dataset_version:VERSION,manifest_sha256:hash,entry_count:2});assert.deepEqual(await operational(),operationalBefore);
    });
    const passed=checks.filter(x=>x.passed).length,result={ok:passed===checks.length,version:'2.339',template:FILE,templateSHA256:sha(TEMPLATE),isolatedPostgreSQL:true,syntheticEntryCount:2,operatingReads:0,operatingWrites:0,passed,failed:checks.length-passed,checks,limitations:['Only isolated synthetic data was deleted. The owner template was not sent to any operating database.','Root must bind a completely validated new provider snapshot and current schema before any separately authorized operating execution.','Committed deletion of old datasets requires explicit restaging for any future restoration.']};
    const out=process.env.SNOTE_CATALOG_PURGE_SQL_RESULT;if(out){fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n');}console.log(JSON.stringify({passed,failed:result.failed,templateSHA256:result.templateSHA256}));
  }finally{await db.close();}
}
module.exports={TEMPLATE,instantiate};if(require.main===module)main().catch(error=>{console.error({code:error.code,message:error.message,where:error.where,stack:error.stack});process.exitCode=1;});
