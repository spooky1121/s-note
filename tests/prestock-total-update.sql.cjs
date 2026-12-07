'use strict';
// Execute the real migration in isolated Postgres WASM with synthetic records.
// Existing auth/membership/write policies are loaded from preserved definitions.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{PGlite}=require('@electric-sql/pglite');
const ROOT=path.resolve(__dirname,'..');
const filename=fs.readdirSync(path.join(ROOT,'supabase/migrations')).find(name=>name.endsWith('_prestock_total_accountant_update.sql'));
assert(filename,'CLI-generated prestock total migration must exist');
const migration=fs.readFileSync(path.join(ROOT,'supabase/migrations',filename),'utf8');
const baseline=JSON.parse(fs.readFileSync(path.join(ROOT,'tests/recycle-bin-db.cjs'),'utf8').match(/^const BASELINE=(.+);$/m)[1]);
const C='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',B='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',NIL='00000000-0000-0000-0000-000000000000';
const A='11111111-1111-4111-8111-111111111111',K='22222222-2222-4222-8222-222222222222',D='33333333-3333-4333-8333-333333333333',I='44444444-4444-4444-8444-444444444444',F='55555555-5555-4555-8555-555555555555',X='66666666-6666-4666-8666-666666666666';
const initial=[['검증 금융',100000,5.125,{legacy:'preserve'}],{unknownRow:{v:[1,'2',null]}},{wrapper:{keep:true},_snote203_meta:{prestock:{total:100000000,bank:'가상 은행',account:'SYNTHETIC-ACCOUNT',holder:'가상 상사',unknown:{nested:[1,2,3]}},unrelated:{preserve:true}}},['다른 금융','120000','3.5']];
function sourceFunction(file,name,tag){const sql=fs.readFileSync(path.join(ROOT,file),'utf8'),start=sql.indexOf('create or replace function '+name+'(');assert(start>=0);const end=sql.indexOf(tag+';',sql.indexOf('as '+tag,start)+('as '+tag).length);assert(end>start);return sql.slice(start,end+tag.length+1);}
(async()=>{const db=new PGlite();await db.waitReady;let cases=0;
 const scalar=async(sql,args=[])=>Object.values((await db.query(sql,args)).rows[0])[0];
 const pass=name=>{cases++;console.log('PASS '+name);};
 async function actor(uid,run,{role='authenticated',claim=role,anonymous=false}={}){await db.exec('set role '+role);await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claim.role',$2,false),set_config('request.jwt.claim.is_anonymous',$3,false)",[uid||'',claim,String(anonymous)]);try{return await run();}finally{await db.exec('reset role');}}
 const update=(uid,total,revision,company=C,options)=>actor(uid,()=>scalar('select public.snote_prestock_total_update($1,$2::bigint,$3::numeric)',[company,revision,total]),options);
 const row=(company=C)=>scalar("select to_jsonb(d) from public.zc_datasets d where company_id=$1 and dataset='finance_limits' and owner_id=$2",[company,NIL]);
 const auditCount=()=>scalar('select count(*)::int from public.zc_audit');
 const denial=(run,code)=>assert.rejects(run,error=>error.code===code);
 const seed=(payload,revision=4)=>db.query("insert into public.zc_datasets(company_id,dataset,owner_id,payload,revision,updated_by,updated_at) values($1,'finance_limits',$2,$3::jsonb,$4,$5,'2026-01-01T00:00:00Z') on conflict(company_id,dataset,owner_id) do update set payload=excluded.payload,revision=excluded.revision,updated_by=excluded.updated_by,updated_at=excluded.updated_at",[C,NIL,JSON.stringify(payload),revision,A]);
 const definitions=()=>db.query("select p.oid::regprocedure::text signature,pg_get_functiondef(p.oid) definition from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in('zc_is_member','zc_can_write','zc_write_dataset') order by signature");
 const dataPermissions=()=>db.query("select c.relname,c.relacl::text acl,c.relrowsecurity rls from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in('zc_datasets','zc_members','zc_audit') order by c.relname");
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
   create schema auth;create table auth.users(id uuid primary key,email_confirmed_at timestamptz default now(),deleted_at timestamptz,banned_until timestamptz);
   create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
   create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('role',current_setting('request.jwt.claim.role',true),'is_anonymous',current_setting('request.jwt.claim.is_anonymous',true)::boolean)$$;
   grant usage on schema public,auth to anon,authenticated,service_role;
   create table public.zc_companies(id uuid primary key);
   create table public.zc_members(user_id uuid primary key,company_id uuid not null references public.zc_companies(id),role text not null,active boolean not null);
   create table public.zc_datasets(company_id uuid not null references public.zc_companies(id),dataset text not null,owner_id uuid not null,payload jsonb not null default 'null',revision integer not null default 1,updated_by uuid references auth.users(id),updated_at timestamptz not null default now(),primary key(company_id,dataset,owner_id));
   create table public.zc_audit(id bigint generated always as identity primary key,company_id uuid not null,actor_id uuid,entity text not null,item_key text not null,action text not null,created_at timestamptz not null default now());
   create schema snote_private;create schema snote_taxonomy_private;`);
  for(const name of['zc_is_member','zc_can_write','zc_write_dataset'])await db.exec(baseline.functions.find(fn=>fn.name===name).definition);
  await db.exec(sourceFunction('supabase/migrations/20261107041621_vehicle_share_acceptance.sql','snote_private.share_actor','$$'));
  await db.exec(sourceFunction('supabase/migrations/202611010005_vehicle_taxonomy.sql','snote_taxonomy_private.member','$function$'));
  await db.exec('alter table public.zc_datasets enable row level security;grant select on public.zc_datasets,public.zc_members to authenticated,anon;create policy zc_datasets_read on public.zc_datasets for select to authenticated using('+baseline.policies.find(policy=>policy.name==='zc_datasets_read').using+');');
  await db.query('insert into public.zc_companies values($1),($2)',[C,B]);
  for(const uid of[A,K,D,I,F,X])await db.query('insert into auth.users(id) values($1)',[uid]);
  for(const[uid,company,role,active]of[[A,C,'admin',true],[K,C,'accountant',true],[D,C,'dealer',true],[I,C,'accountant',false],[F,B,'accountant',true]])await db.query('insert into public.zc_members values($1,$2,$3,$4)',[uid,company,role,active]);
  const permissionsBefore=await dataPermissions(),definitionsBefore=await definitions();
  await db.exec(migration);await db.exec(migration);
  assert.deepEqual(await definitions(),definitionsBefore);assert.deepEqual(await dataPermissions(),permissionsBefore);
  const privileges=await db.query("select role,has_function_privilege(role,'public.snote_prestock_total_update(uuid,bigint,numeric)','execute') public_rpc,has_function_privilege(role,'snote_prestock_private.update_total(uuid,bigint,numeric)','execute') private_rpc,has_schema_privilege(role,'snote_prestock_private','usage') private_schema,has_table_privilege(role,'public.zc_datasets','insert,update,delete') direct_write from unnest(array['anon','authenticated','service_role']) role");
  assert.deepEqual(privileges.rows,[{role:'anon',public_rpc:false,private_rpc:false,private_schema:false,direct_write:false},{role:'authenticated',public_rpc:true,private_rpc:true,private_schema:true,direct_write:false},{role:'service_role',public_rpc:false,private_rpc:false,private_schema:false,direct_write:false}]);
  const functions=await db.query("select n.nspname,p.prosecdef,p.proconfig from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.proname in('snote_prestock_total_update','update_total') order by n.nspname");
  assert.deepEqual(functions.rows,[{nspname:'public',prosecdef:false,proconfig:['search_path=""']},{nspname:'snote_prestock_private',prosecdef:true,proconfig:['search_path=""']}]);
  pass('idempotent migration restricts RPC execution and leaves existing dataset permissions, generic write functions and RLS unchanged');

  await seed(initial);
  for(const[company,dataset,owner,payload]of[[C,'finance',NIL,[{id:'finance-synthetic',amount:234}]],[C,'prestock',NIL,[{id:'prestock-synthetic',amount:567,repaid:false}]],[C,'cars',D,[{id:'vehicle-synthetic',plate:'000가0000'}]],[B,'finance_limits',NIL,[['타상사',789,3],{_snote203_meta:{prestock:{total:456}}}]]])await db.query('insert into public.zc_datasets(company_id,dataset,owner_id,payload,revision) values($1,$2,$3,$4::jsonb,8)',[company,dataset,owner,JSON.stringify(payload)]);
  const othersBefore=await db.query("select * from public.zc_datasets where not(company_id=$1 and dataset='finance_limits') order by company_id,dataset,owner_id",[C]);
  const result=await update(K,250000000,4),expected=structuredClone(initial);expected[2]._snote203_meta.prestock.total=250000000;
  assert.deepEqual(result,{ok:true,companyId:C,revision:5,payload:expected});
  const current=await row();assert.deepEqual(current.payload,expected);assert.equal(current.revision,5);assert.equal(current.updated_by,K);assert.notEqual(current.updated_at,'2026-01-01T00:00:00+00:00');
  assert.deepEqual(await db.query("select * from public.zc_datasets where not(company_id=$1 and dataset='finance_limits') order by company_id,dataset,owner_id",[C]),othersBefore);
  assert.deepEqual((await db.query('select company_id,actor_id,entity,item_key,action from public.zc_audit')).rows,[{company_id:C,actor_id:K,entity:'dataset',item_key:'finance_limits:'+NIL,action:'prestock_total_update'}]);
  assert.deepEqual(await actor(K,()=>scalar("select jsonb_build_object('ok',true,'companyId',company_id,'revision',revision,'payload',payload) from public.zc_datasets where company_id=$1 and dataset='finance_limits' and owner_id=$2",[C,NIL])),result);
  pass('accountant updates only total; every lender, array position, account field, unknown metadata and unrelated ledger/tenant row remains identical with canonical readback and audit');

  const snapshot=await row(),audits=await auditCount();
  assert.deepEqual(await update(A,250000000,5),result);assert.deepEqual(await row(),snapshot);assert.equal(await auditCount(),audits);
  await denial(()=>update(K,250000000,4),'40001');await denial(()=>update(K,333,4),'40001');await denial(()=>update(K,333,0),'40001');
  assert.deepEqual(await row(),snapshot);assert.equal(await auditCount(),audits);
  assert.equal((await update(A,260000000,5)).revision,6);await denial(()=>update(K,270000000,5),'40001');
  pass('current same-value ACK is read-only while all stale CAS requests, including same-value retries and a second writer, conflict without audit or mutation');

  const accessSnapshot=await row(),accessAudits=await auditCount();
  for(const uid of[D,I,F,X])await denial(()=>update(uid,333,6),'42501');
  await denial(()=>update(K,333,6,B),'42501');await denial(()=>update(K,333,6,null),'42501');
  await denial(()=>update('',333,6),'42501');await denial(()=>update(K,333,6,C,{role:'anon'}),'42501');
  await denial(()=>update(K,333,6,C,{anonymous:true}),'42501');await denial(()=>update(K,333,6,C,{claim:'anon'}),'42501');
  for(const assignment of["email_confirmed_at=null","deleted_at=now()","banned_until=now()+interval '1 day'"]){await db.query('update auth.users set '+assignment+' where id=$1',[K]);await denial(()=>update(K,333,6),'42501');await db.query('update auth.users set email_confirmed_at=now(),deleted_at=null,banned_until=null where id=$1',[K]);}
  assert.deepEqual(await row(),accessSnapshot);assert.equal(await auditCount(),accessAudits);
  await denial(()=>actor(D,()=>scalar('select snote_prestock_private.update_total($1,6,333)',[C])),'42501');
  pass('anonymous, missing/inactive/dealer/foreign memberships and anonymous/unconfirmed/deleted/banned sessions cannot mutate or bypass through the private implementation');

  for(const value of[null,-1,'0.1','9999999999999.1','10000000000000','NaN','Infinity','-Infinity'])await denial(()=>update(K,value,6),'22023');
  for(const revision of[null,-1,'2147483648','9223372036854775807'])await denial(()=>update(K,1,revision),'22023');
  assert.deepEqual(await row(),accessSnapshot);assert.equal(await auditCount(),accessAudits);
  assert.equal((await update(K,0,6)).payload[2]._snote203_meta.prestock.total,0);
  assert.equal((await update(K,'9999999999999',7)).payload[2]._snote203_meta.prestock.total,9999999999999);
  pass('exact zero and 13-digit maximum round-trip; null, fractions, negative, over-limit, NaN/infinities and unsafe revisions reject atomically');

  for(const payload of[null,{},'bad',[1],['_snote203_meta'],[{_snote203_meta:null}],[{_snote203_meta:[]}],[{_snote203_meta:{prestock:null}}],[{_snote203_meta:{prestock:[]}}],[{_snote203_meta:{}},{_snote203_meta:{}}]]){await seed(payload);const before=await row(),count=await auditCount();await denial(()=>update(K,100,4),'22023');assert.deepEqual(await row(),before);assert.equal(await auditCount(),count);}
  await seed([{_snote203_meta:{prestock:{total:1},keep:'x'.repeat(3000000)}}]);const large=await row();await denial(()=>update(K,2,4),'22023');assert.deepEqual(await row(),large);
  await seed([{_snote203_meta:{prestock:{total:1}}}],2147483647);await denial(()=>update(K,2,2147483647),'22023');assert.equal((await update(K,1,2147483647)).revision,2147483647);
  pass('malformed/ambiguous metadata, invalid root rows, oversized payloads and revision overflow fail without rewriting existing settings');

  for(const payload of[[],[['legacy',123,4],{unknownRow:true}],[{keep:'outer',_snote203_meta:{unknown:{keep:true}}}]]){await seed(payload);const expected=structuredClone(payload);if(expected[0]?._snote203_meta)expected[0]._snote203_meta.prestock={total:1234};else expected.push({_snote203_meta:{prestock:{total:1234}}});assert.deepEqual((await update(K,1234,4)).payload,expected);}
  await db.query("delete from public.zc_datasets where company_id=$1 and dataset='finance_limits'",[C]);
  const absentAudits=await auditCount();await denial(()=>update(K,1234,1),'40001');assert.equal(await auditCount(),absentAudits);
  const created=await update(K,1234,0);assert.deepEqual(created,{ok:true,companyId:C,revision:1,payload:[{_snote203_meta:{prestock:{total:1234}}}]});
  await denial(()=>update(A,1234,0),'40001');assert.equal(await auditCount(),absentAudits+1);assert.deepEqual((await row()).payload,created.payload);
  pass('legacy metadata absence is extended without lender defaults; expected-zero initializes one canonical NIL row and repeated first saves conflict');

  await db.exec("create function public.fail_fixture_audit() returns trigger language plpgsql as $$begin if current_setting('fixture.fail_audit',true)='1' then raise exception 'SYNTHETIC_AUDIT_FAILURE';end if;return new;end$$;create trigger fail_fixture_audit before insert on public.zc_audit for each row execute function public.fail_fixture_audit();");
  const beforeFailure=await row(),beforeAuditFailure=await auditCount();await db.query("select set_config('fixture.fail_audit','1',false)");
  await assert.rejects(()=>update(K,5678,1),/SYNTHETIC_AUDIT_FAILURE/);assert.deepEqual(await row(),beforeFailure);assert.equal(await auditCount(),beforeAuditFailure);
  await db.query("select set_config('fixture.fail_audit','0',false)");assert.equal((await update(K,5678,1)).revision,2);
  assert.deepEqual(await definitions(),definitionsBefore);assert.deepEqual(await dataPermissions(),permissionsBefore);
  pass('audit insert failure rolls back payload/revision/actor atomically and retry succeeds with unchanged preexisting permission functions');
  console.log('PASS '+cases+' prestock total SQL groups ('+filename+')');
 }finally{await db.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
