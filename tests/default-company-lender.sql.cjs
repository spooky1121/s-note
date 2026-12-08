'use strict';
// Real functions/RLS in isolated PostgreSQL WASM. No hosted DB or business writes.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),{PGlite}=require('@electric-sql/pglite');
const ROOT=path.resolve(__dirname,'..'),OUT=process.env.SNOTE_DEFAULT_LENDER_ARTIFACT_DIR||'/tmp/snote-default-lender';
const C='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',D='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',NIL='00000000-0000-0000-0000-000000000000';
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222',AC='33333333-3333-4333-8333-333333333333',OFF='44444444-4444-4444-8444-444444444444';
const BASELINE=JSON.parse(fs.readFileSync(path.join(ROOT,'tests/recycle-bin-db.cjs'),'utf8').match(/^const BASELINE=(.+);$/m)[1]);
const oldFile='supabase/migrations/20261115092145_dealer_inventory_finance_rates.sql',newFile='supabase/migrations/20261208154400_required_company_inventory_lender.sql';
async function fixture(){
 const db=new PGlite();await db.waitReady;
 await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,email_confirmed_at timestamptz default now(),deleted_at timestamptz,banned_until timestamptz);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('role',current_setting('request.jwt.claim.role',true),'is_anonymous',false)$$;grant usage on schema auth,public to anon,authenticated,service_role;create table public.zc_companies(id uuid primary key);create table public.zc_members(user_id uuid,company_id uuid,role text,active boolean);create table public.zc_datasets(company_id uuid,owner_id uuid,dataset text,payload jsonb,primary key(company_id,owner_id,dataset));create schema snote_private;create table snote_private.vehicle_shares(company_id uuid,owner_id uuid,car_id text,recipient_id uuid,recipient_company_id uuid,state text,permission text default 'read');");
 await db.exec(BASELINE.functions.find(r=>r.name==='zc_is_member').definition);
 await db.exec('alter table public.zc_datasets enable row level security;grant select on public.zc_datasets,public.zc_members to authenticated;create policy zc_datasets_read on public.zc_datasets for select to authenticated using('+BASELINE.policies.find(r=>r.name==='zc_datasets_read').using+')');
 await db.query('insert into public.zc_companies values($1),($2)',[C,D]);
 for(const[id,role,active]of[[A,'dealer',true],[B,'admin',true],[AC,'accountant',true],[OFF,'dealer',false]]){await db.query('insert into auth.users(id) values($1)',[id]);await db.query('insert into public.zc_members values($1,$2,$3,$4)',[id,C,role,active]);}
 await db.exec(fs.readFileSync(path.join(ROOT,'supabase/migrations/202611010005_vehicle_taxonomy.sql'),'utf8'));
 const share=fs.readFileSync(path.join(ROOT,'supabase/migrations/20261107041621_vehicle_share_acceptance.sql'),'utf8');await db.exec(share.slice(share.indexOf('create or replace function snote_private.share_member'),share.indexOf('create or replace function snote_private.vehicle_share(')));
 await db.exec(fs.readFileSync(path.join(ROOT,oldFile),'utf8'));
 const scalar=async(q,p=[])=>Object.values((await db.query(q,p)).rows[0])[0];
 async function actor(id,fn,role='authenticated'){await db.exec('set role '+role);await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.role',$2,false)",[id||'',role]);try{return await fn();}finally{await db.exec('reset role');}}
 const list=(id=A,company=C)=>actor(id,()=>scalar('select public.snote_dealer_finance_rates_list($1)',[company]));
 const save=(rates,revision,id=A,company=C,expected=id)=>actor(id,()=>scalar('select public.snote_dealer_finance_rates_save($1,$2,$3::jsonb,$4)',[company,expected,JSON.stringify(rates),revision]));
 const dataset=payload=>db.query("insert into public.zc_datasets values($1,$2,'finance_limits',$3::jsonb) on conflict(company_id,owner_id,dataset) do update set payload=excluded.payload",[C,NIL,JSON.stringify(payload)]);
 const metadata=()=>db.query("select md5(prosrc) body_md5,prosecdef,provolatile,proconfig,proacl::text acl from pg_proc where oid='snote_dealer_rate_private.company_fallback(uuid)'::regprocedure").then(r=>r.rows[0]);
 return{db,scalar,actor,list,save,dataset,metadata,own:result=>result.profiles.find(r=>r.ownerId===A&&r.companyId===C),apply:()=>db.exec(fs.readFileSync(path.join(ROOT,newFile),'utf8'))};
}
module.exports={fixture,constants:{A,B,AC,OFF,C,D,NIL},migration:newFile};
if(require.main===module)(async()=>{
 const f=await fixture(),{db,scalar,actor,list,save,dataset,metadata,own,apply}=f,results=[];
 const pass=name=>{results.push(name);console.log('PASS '+name);},denied=async(fn,code='42501')=>assert.rejects(fn,e=>e.code===code);
 try{
  const before=await metadata();assert.equal(before.body_md5,'151cc5f5aa3c9cc592f2feefc056727f');await apply();await apply();const after=await metadata();assert.deepEqual({...after,body_md5:before.body_md5},before);assert.equal(after.prosecdef,false);assert.equal(after.provolatile,'s');assert.equal(after.acl,'{postgres=X/postgres}');
  let profile=own(await list());assert.deepEqual(profile.lenderNames,['KB캐피탈','JB우리금융','메리츠','현대캐피탈','상사재고']);assert.deepEqual(profile.fallbackRates,{});assert.equal(await scalar('select count(*)::int from public.zc_datasets'),0);assert.equal(await scalar('select count(*)::int from snote_dealer_rate_private.profiles'),0);
  pass('idempotent names-only migration retains private ACL, invoker/STABLE/search_path and creates no finance/profile records');
  const payload=[['사용자금융',0,null],['상사재고',0,0],['상사재고',999,9],['기존금융',123456.789,7.25],{_snote203_meta:{prestock:{total:0,custom:'preserved'},revision:17}}];await dataset(payload);const stored=await scalar('select jsonb_agg(to_jsonb(d)) from public.zc_datasets d');
  profile=own(await list());assert.deepEqual(profile.lenderNames,['사용자금융','상사재고','기존금융']);assert.deepEqual(profile.fallbackRates,{'상사재고':0,'기존금융':7.25});assert.equal(Object.hasOwn(profile.fallbackRates,'사용자금융'),false);assert(!JSON.stringify(profile).includes('123456'));assert(!JSON.stringify(profile).includes('prestock'));await apply();assert.deepEqual(await scalar('select jsonb_agg(to_jsonb(d)) from public.zc_datasets d'),stored);
  pass('custom names, explicit zero and first configured rate survive dedup without exposing or rewriting limit/metadata values');
  await dataset([['기존금융',0,null]]);profile=own(await list());assert.deepEqual(profile.lenderNames,['기존금융','상사재고']);assert.deepEqual(profile.fallbackRates,{});await dataset([]);assert.deepEqual(own(await list()).lenderNames,['상사재고']);await dataset({unexpected:true});assert.deepEqual(own(await list()).lenderNames,[]);
  pass('required choice has an unknown rate while malformed data retains prior fail-closed server projection');
  const hundred=Array.from({length:100},(_,i)=>['사용자금융'+i,0,i===0?0:null]);await dataset(hundred);profile=own(await list());assert.equal(profile.lenderNames.length,100);assert.deepEqual(profile.lenderNames,hundred.map(r=>r[0]));assert.deepEqual(profile.fallbackRates,{'사용자금융0':0});const boundaryStored=await scalar('select payload from public.zc_datasets where dataset=\'finance_limits\'');
  const saved=await save({'상사재고':4.25},0);assert.equal(saved.rates['상사재고'],4.25);assert.equal(saved.revision,1);const hundredRates=Object.fromEntries([...hundred.slice(0,99).map(([n])=>[n,0]),['상사재고',4.25]]);const full=await save(hundredRates,1);assert.equal(Object.keys(full.rates).length,100);await denied(()=>save({...hundredRates,'사용자금융99':1},2),'22023');assert.equal(own(await list()).revision,2);assert.deepEqual(own(await list()).rates,hundredRates);assert.deepEqual(await scalar('select payload from public.zc_datasets where dataset=\'finance_limits\''),boundaryStored);
  const originalOverrides=Object.fromEntries(hundred.map(([name],index)=>[name,index%100]));await save(originalOverrides,2);await denied(()=>save({...originalOverrides,'상사재고':4.25},3),'22023');assert.equal(own(await list()).revision,3);assert.deepEqual(own(await list()).rates,originalOverrides);
  pass('legacy 100 names remain API-compatible and default personal rate saves with original 100-override cap/CAS intact');
  await denied(()=>save({'상사재고':1},2,A,C,B));await denied(()=>save({'상사재고':1},2,A,D));await denied(()=>list(A,D));await denied(()=>save({'상사재고':1},0,AC));await denied(()=>list(OFF));await denied(()=>actor(A,()=>scalar("select snote_dealer_rate_private.company_fallback('"+C+"'::uuid)")));await denied(()=>actor(A,()=>scalar('select public.snote_dealer_finance_rates_list(\''+C+'\'::uuid)'),'anon'));assert.equal((await actor(A,()=>db.query("select * from public.zc_datasets where dataset='finance_limits'"))).rows.length,0);
  pass('existing company/actor/role/helper/dataset authorization remains unchanged');
  fs.mkdirSync(OUT,{recursive:true});fs.writeFileSync(path.join(OUT,'sql-receipt.json'),JSON.stringify({ok:true,migration:newFile,sha256:crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT,newFile))).digest('hex'),before,after,results,productionWrites:0},null,2)+'\n');
 }finally{await db.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
