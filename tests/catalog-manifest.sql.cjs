'use strict';
// Isolated PostgreSQL only. All catalog observations, companies and vehicle rows
// are synthetic. No hosted database or source-provider request is made.
// NODE_PATH=/workspace/work/deps/node_modules node tests/catalog-manifest.sql.cjs
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const ROOT = path.resolve(__dirname, '..');
const FILE = '20261210123944_vehicle_catalog_manifest.sql';
const SQL = fs.readFileSync(path.join(ROOT, 'supabase/migrations', FILE), 'utf8');
const DOWN = fs.readFileSync(path.join(ROOT, 'supabase/rollbacks', FILE), 'utf8');
const INITIAL = fs.readFileSync(path.join(ROOT, 'supabase/migrations/202611010005_vehicle_taxonomy.sql'), 'utf8');
const CATALOG = fs.readFileSync(path.join(ROOT, 'supabase/migrations/20261107002437_researched_vehicle_catalog_replacement.sql'), 'utf8');
const COMPANY = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const FOREIGN = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const DEALER = '11111111-1111-4111-8111-111111111111';
const ADMIN = '22222222-2222-4222-8222-222222222222';
const ACCOUNTANT = '33333333-3333-4333-8333-333333333333';
const OTHER = '44444444-4444-4444-8444-444444444444';
const INACTIVE = '55555555-5555-4555-8555-555555555555';
const UNASSIGNED = '66666666-6666-4666-8666-666666666666';
const VIEWER = '77777777-7777-4777-8777-777777777777';
const checks = [];
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
let db;
const q = (sql, args = []) => db.query(sql, args);
const scalar = async (sql, args = []) => Object.values((await q(sql, args)).rows[0])[0];
async function as(role, actor, operation, claims = {}) {
  assert(['anon', 'authenticated', 'service_role'].includes(role));
  await q("select set_config('request.jwt.claim.sub',$1,false)", [actor || '']);
  await q("select set_config('request.jwt.claims',$1,false)", [JSON.stringify(claims)]);
  await db.exec('set role ' + role);
  try { return await operation(); } finally { await db.exec('reset role'); }
}
const manifest = (actor = DEALER, role = 'authenticated', claims) => as(role, actor, () => scalar('select public.snote_vehicle_catalog_manifest()'), claims);
const research = (actor = DEALER) => as('authenticated', actor, () => scalar('select public.snote_research_vehicle_catalog_list()'));
const customs = (actor = DEALER) => as('authenticated', actor, () => scalar('select public.snote_vehicle_taxonomy_list()'));
async function reject(operation, codes = ['42501']) { await assert.rejects(operation, error => codes.includes(error.code)); }
async function test(name, operation) {
  try { await operation(); checks.push({ name, passed: true }); console.log('PASS', name); }
  catch (error) { checks.push({ name, passed: false, code: error.code, message: error.message }); process.exitCode = 1; console.error('FAIL', name, error.code || error.name, error.message); }
}
const record = (id, model = 'Synthetic global model') => ({ id, researchId: id, make: 'Synthetic', group: 'Group', model, grade: 'Trim', subgrade: '', model_year: '2026', market: 'KR', sourceUrl: 'https://example.invalid/source', evidence: [{ text: 'CATALOG_ENTRY_PAYLOAD_MUST_NOT_DOWNLOAD' }] });
function document(version, records) { return JSON.stringify({ schemaVersion: 1, catalogVersion: version, counts: { records: records.length }, records }, null, 2) + '\n'; }
async function stage(version, records, expectedCount = records.length) {
  const raw = document(version, records), sha = hash(raw);
  await q('insert into snote_catalog_private.datasets(dataset_version,manifest_sha256,expected_count,raw_document) values($1,$2,$3,$4)', [version, sha, expectedCount, raw]);
  await q(`insert into snote_catalog_private.catalog_entries(dataset_version,research_id,ordinal,payload)
    select $1, r.payload->>'id', r.ordinal::integer, r.payload
    from jsonb_array_elements($2::jsonb->'records') with ordinality as r(payload,ordinal)`, [version, raw]);
  return { version, sha, count: records.length, raw };
}
const activate = item => scalar('select snote_catalog_private.activate_dataset($1,$2)', [item.version, item.sha]);
const expected = item => ({ dataset_version: item.version, manifest_sha256: item.sha, entry_count: item.count });
async function existingFunctions() {
  return scalar(`select jsonb_object_agg(n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')',
    jsonb_build_object('oid',p.oid,'owner',p.proowner,'acl',p.proacl,'definer',p.prosecdef,'config',p.proconfig,'definition',pg_get_functiondef(p.oid)))
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname in('public','auth','snote_catalog_private','snote_taxonomy_private')
    and not(n.nspname='public' and p.proname='snote_vehicle_catalog_manifest')
    and not(n.nspname='snote_catalog_private' and p.proname='catalog_manifest')`);
}
async function protectedRows() {
  return scalar(`select jsonb_build_object(
    'companies',(select jsonb_agg(to_jsonb(r) order by id) from public.zc_companies r),
    'members',(select jsonb_agg(to_jsonb(r) order by user_id,company_id) from public.zc_members r),
    'vehicles',(select jsonb_agg(to_jsonb(r) order by company_id,owner_id,dataset) from public.zc_datasets r),
    'legacySource',(select jsonb_agg(to_jsonb(r) order by id) from public.zc_vehicle_taxonomy r),
    'legacyBackup',(select jsonb_agg(to_jsonb(r) order by id) from snote_catalog_private.legacy_entries r),
    'legacyManifest',(select jsonb_agg(to_jsonb(r)) from snote_catalog_private.legacy_backup_manifest r),
    'custom',(select jsonb_agg(to_jsonb(r) order by id) from snote_catalog_private.custom_entries r),
    'datasets',(select jsonb_agg(to_jsonb(r) order by dataset_version) from snote_catalog_private.datasets r),
    'entries',(select jsonb_agg(to_jsonb(r) order by dataset_version,ordinal) from snote_catalog_private.catalog_entries r),
    'active',(select jsonb_agg(to_jsonb(r)) from snote_catalog_private.active_dataset r))`);
}
async function boundaries() {
  return scalar(`select jsonb_build_object(
    'schemas',(select jsonb_object_agg(nspname,jsonb_build_object('owner',nspowner,'acl',nspacl)) from pg_namespace where nspname in('public','auth','snote_catalog_private','snote_taxonomy_private')),
    'tables',(select jsonb_object_agg(n.nspname||'.'||c.relname,jsonb_build_object('owner',c.relowner,'acl',c.relacl,'rls',c.relrowsecurity,'force',c.relforcerowsecurity))
      from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind='r' and n.nspname in('public','snote_catalog_private')),
    'policies',(select jsonb_agg(to_jsonb(r) order by schemaname,tablename,policyname) from pg_policies r where schemaname in('public','snote_catalog_private')))`);
}
async function createCatalogManifestFixture() {
  db = new PGlite(); await db.waitReady;
  try {
    await db.exec(`create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;
      create schema auth;grant usage on schema public,auth to anon,authenticated,service_role;
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      create table public.zc_companies(id uuid primary key,name text not null);
      create table public.zc_members(user_id uuid,company_id uuid references public.zc_companies(id),role text,active boolean not null default true,primary key(user_id,company_id));
      create table public.zc_datasets(company_id uuid,owner_id uuid,dataset text,payload jsonb,primary key(company_id,owner_id,dataset));
      alter table public.zc_datasets enable row level security;
      create policy original_vehicle_policy on public.zc_datasets for select to authenticated using(false);
      grant select on public.zc_datasets to authenticated;`);
    await q('insert into public.zc_companies values($1,$2),($3,$4)', [COMPANY, 'Synthetic company', FOREIGN, 'Foreign synthetic company']);
    for (const [actor, company, role, active] of [[DEALER,COMPANY,'dealer',true],[ADMIN,COMPANY,'admin',true],[ACCOUNTANT,COMPANY,'accountant',true],[OTHER,FOREIGN,'dealer',true],[INACTIVE,COMPANY,'dealer',false],[VIEWER,COMPANY,'viewer',true]]) await q('insert into public.zc_members values($1,$2,$3,$4)', [actor,company,role,active]);
    await q("insert into public.zc_datasets values($1,$2,'cars',$3::jsonb),($4,$5,'cars',$6::jsonb)", [COMPANY,DEALER,JSON.stringify([{ id:'saved-car', model:'SAVED_VEHICLE_MUST_NOT_CHANGE', taxonomyCatalogRef:'previous-version:old-id', price:12345678 }]),FOREIGN,OTHER,JSON.stringify([{ id:'foreign-car', model:'FOREIGN_VEHICLE_MUST_NOT_LEAK' }])]);
    await db.exec(INITIAL);
    for (const company of [COMPANY,FOREIGN]) await q('insert into public.zc_vehicle_taxonomy(company_id,make,group_name,model,grade,created_by) values($1,$2,$3,$4,$5,$6)', [company,'Legacy make','Legacy group','LEGACY_COMPANY_ROW_MUST_NOT_LEAK','Legacy grade',company===COMPANY?DEALER:OTHER]);
    await db.exec(CATALOG);
    const first = await stage('synthetic-manifest-v1', [record('same-global-1'),record('same-global-2')]);
    await activate(first);
    for (const [actor, company, name] of [[DEALER,COMPANY,'OWN_CUSTOM_ENTRY_MUST_NOT_LEAK'],[OTHER,FOREIGN,'FOREIGN_CUSTOM_ENTRY_MUST_NOT_LEAK']]) await as('authenticated',actor,()=>scalar('select public.snote_vehicle_taxonomy_upsert($1::jsonb,$2::uuid)', [JSON.stringify({ make:'Synthetic custom', group:name, model:'Custom model', grade:'', subgrade:'', model_year:'2026' }),company]));
    return { db, first, constants: { COMPANY, FOREIGN, DEALER, ADMIN, ACCOUNTANT, OTHER, INACTIVE, UNASSIGNED, VIEWER } };
  } catch (error) { await db.close(); throw error; }
}
async function main() {
  const { first } = await createCatalogManifestFixture();
  try {
    const beforeRows = await protectedRows(), beforeFunctions = await existingFunctions(), beforeBoundaries = await boundaries();
    await db.exec(SQL);
    await test('adding manifest RPC preserves all existing functions, OIDs, owners, grants, table policies and complete business/catalog rows', async () => {
      assert.deepEqual(await protectedRows(),beforeRows);assert.deepEqual(await existingFunctions(),beforeFunctions);assert.deepEqual(await boundaries(),beforeBoundaries);
    });
    await test('public invoker/private definer entrypoints have empty search paths and authenticated-only execute', async () => {
      for (const [fn,definer] of [['public.snote_vehicle_catalog_manifest()',false],['snote_catalog_private.catalog_manifest()',true]]) {
        const meta=(await q('select prosecdef,proconfig from pg_proc where oid=$1::regprocedure',[fn])).rows[0];assert.equal(meta.prosecdef,definer);assert(meta.proconfig.includes('search_path=""'));
        for(const role of ['anon','authenticated','service_role'])assert.equal(await scalar("select has_function_privilege($1,$2,'EXECUTE')",[role,fn]),role==='authenticated');
      }
      for(const table of ['datasets','catalog_entries','active_dataset','custom_entries','legacy_entries','legacy_backup_manifest'])for(const role of ['anon','authenticated','service_role'])for(const privilege of ['SELECT','INSERT','UPDATE','DELETE','TRUNCATE'])assert.equal(await scalar('select has_table_privilege($1,$2,$3)',[role,'snote_catalog_private.'+table,privilege]),false);
      assert.equal(await scalar("select has_function_privilege('authenticated','snote_taxonomy_private.member(boolean)','EXECUTE')"),false);
    });
    await test('active manifest is exactly three scalar fields and contains no entry, raw document, custom, company or vehicle content', async () => {
      const data=await manifest();assert.deepEqual(data,expected(first));assert.deepEqual(Object.keys(data).sort(),['dataset_version','manifest_sha256','entry_count'].sort());assert(Buffer.byteLength(JSON.stringify(data),'utf8')<250);
      assert(!JSON.stringify(data).includes('MUST_NOT'));assert.equal(typeof data.entry_count,'number');assert.equal(data.entry_count,2);
      assert.deepEqual((await research()).entries,JSON.parse(first.raw).records);
      assert((await customs()).entries[0].group.includes('OWN_CUSTOM'));assert((await customs(OTHER)).entries[0].group.includes('FOREIGN_CUSTOM'));
    });
    await test('all legitimate roles and companies receive only the same global active identity, independent of their custom entries', async () => {
      for(const actor of [DEALER,ADMIN,ACCOUNTANT,OTHER])assert.deepEqual(await manifest(actor),expected(first));
      const spoof={role:'service_role',company_id:FOREIGN,user_metadata:{role:'admin',company_id:FOREIGN}};
      assert.deepEqual(await manifest(DEALER,'authenticated',spoof),expected(first));assert.deepEqual(await customs(),{company_id:COMPANY,entries:(await customs()).entries});
    });
    await test('anonymous, service-role, missing-subject, inactive, nonmember and unsupported-role callers cannot read metadata', async () => {
      for(const role of ['anon','service_role'])await reject(()=>manifest(DEALER,role));
      for(const actor of [null,INACTIVE,UNASSIGNED,VIEWER]){await reject(()=>manifest(actor));await reject(()=>manifest(actor,'authenticated',{role:'admin',company_id:COMPANY,user_metadata:{role:'admin'}}));}
      for(const role of ['anon','service_role'])await reject(()=>as(role,DEALER,()=>scalar('select snote_catalog_private.catalog_manifest()')));
    });
    await test('actual membership loss and ambiguous company membership are checked on every call', async () => {
      await q('update public.zc_members set active=false where user_id=$1',[DEALER]);try{await reject(()=>manifest());}finally{await q('update public.zc_members set active=true where user_id=$1',[DEALER]);}
      await q("insert into public.zc_members values($1,$2,'dealer',true)",[DEALER,FOREIGN]);try{await reject(()=>manifest());}finally{await q('delete from public.zc_members where user_id=$1 and company_id=$2',[DEALER,FOREIGN]);}
      assert.deepEqual(await manifest(),expected(first));
    });
    await test('a missing active pointer fails closed without falling back to a staged or old dataset', async () => {
      const pointer=(await q('select * from snote_catalog_private.active_dataset')).rows[0];await q('delete from snote_catalog_private.active_dataset');
      try{await reject(()=>manifest(),['55000']);}finally{await q('insert into snote_catalog_private.active_dataset(singleton,dataset_version,activated_at) values($1,$2,$3)',[pointer.singleton,pointer.dataset_version,pointer.activated_at]);}
      assert.deepEqual(await manifest(),expected(first));
    });
    const staged=await stage('synthetic-staged-not-active',[record('staged-private-payload')]);
    await test('a pointer to an unactivated dataset never exposes that staged manifest', async () => {
      await q('update snote_catalog_private.active_dataset set dataset_version=$1',[staged.version]);
      try{await reject(()=>manifest(),['55000']);}finally{await q('update snote_catalog_private.active_dataset set dataset_version=$1',[first.version]);}
      assert.deepEqual(await manifest(),expected(first));await reject(()=>q("update snote_catalog_private.active_dataset set dataset_version='missing-dataset'"),['23503']);assert.deepEqual(await manifest(),expected(first));
    });
    await test('existing activate verification rejects invalid stages without moving manifest and rollback restores the previous identity', async () => {
      const invalid=await stage('synthetic-invalid-count',[record('bad-count')],2);await reject(()=>activate(invalid),['22023']);assert.deepEqual(await manifest(),expected(first));
      const second=await stage('synthetic-manifest-v2',[record('new-global')]);const activation=await activate(second);assert.equal(activation.previous_version,first.version);assert.deepEqual(await manifest(),expected(second));
      const rollback=await activate(first);assert.equal(rollback.previous_version,second.version);assert.deepEqual(await manifest(),expected(first));
      assert.equal((await research()).entries.length,2);assert.deepEqual((await protectedRows()).vehicles,beforeRows.vehicles);
    });
    await test('clients cannot alter active identity or obtain catalog/legacy/custom rows through direct table access', async () => {
      for(const table of ['datasets','catalog_entries','active_dataset','custom_entries','legacy_entries','legacy_backup_manifest'])await reject(()=>as('authenticated',DEALER,()=>q('select * from snote_catalog_private.'+table)));
      await reject(()=>as('authenticated',DEALER,()=>q('update snote_catalog_private.active_dataset set dataset_version=$1',[staged.version])));
      await reject(()=>as('authenticated',DEALER,()=>activate(staged)));assert.deepEqual(await manifest(),expected(first));
    });
    await test('reapplying the new RPC migration changes no rows, catalog/custom behavior or existing function and table boundaries', async () => {
      const rows=await protectedRows(),funcs=await existingFunctions(),bounds=await boundaries(),custom=await customs(),full=await research();await db.exec(SQL);
      assert.deepEqual(await protectedRows(),rows);assert.deepEqual(await existingFunctions(),funcs);assert.deepEqual(await boundaries(),bounds);assert.deepEqual(await customs(),custom);assert.deepEqual(await research(),full);assert.deepEqual(await manifest(),expected(first));
    });
    await test('RPC rollback removes only its two functions, retains active/global/custom/legacy/vehicle data, and supports clean reapply', async () => {
      const rows=await protectedRows(),funcs=await existingFunctions(),bounds=await boundaries(),full=await research(),custom=await customs();await db.exec(DOWN);
      assert.equal(await scalar("select to_regprocedure('public.snote_vehicle_catalog_manifest()')"),null);assert.equal(await scalar("select to_regprocedure('snote_catalog_private.catalog_manifest()')"),null);
      assert.deepEqual(await protectedRows(),rows);assert.deepEqual(await existingFunctions(),funcs);assert.deepEqual(await boundaries(),bounds);assert.deepEqual(await research(),full);assert.deepEqual(await customs(),custom);await db.exec(DOWN);await db.exec(SQL);assert.deepEqual(await manifest(),expected(first));
    });
    const passed=checks.filter(x=>x.passed).length,result={ok:passed===checks.length,version:'2.339',isolatedPostgreSQL:true,migration:FILE,migrationSHA256:hash(SQL),rollbackSHA256:hash(DOWN),passed,failed:checks.length-passed,checks,operatingReads:0,operatingWrites:0,documentation:['https://supabase.com/docs/guides/database/functions'],limitations:['Real hosted membership/schema/ACL drift must be checked separately before deployment. No operating database or provider was accessed.','Default changelog HTTP fetch was blocked by the execution proxy; current official function security docs were retrieved with the connected documentation tool.']};
    const out=process.env.SNOTE_CATALOG_MANIFEST_SQL_RESULT;if(out){fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n');}
    console.log(JSON.stringify({passed,failed:result.failed,migration:FILE,migrationSHA256:result.migrationSHA256}));
  } finally {await db.close();}
}
module.exports={FILE,SQL,DOWN,createCatalogManifestFixture};if(require.main===module)main().catch(error=>{console.error({code:error.code,message:error.message,where:error.where,stack:error.stack});process.exitCode=1;});
