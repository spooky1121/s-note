'use strict';
// Real PostgreSQL projection, roles and RLS over synthetic rows only.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {test}=require('node:test');
const {PGlite}=require('@electric-sql/pglite');
const ROOT=path.resolve(__dirname,'..'),MIGRATION='20261218043136_company_inventory_listings.sql';
const COMPANY='10000000-0000-4000-8000-000000000001',FOREIGN='10000000-0000-4000-8000-000000000002';
const OWNER='20000000-0000-4000-8000-000000000001',PEER='20000000-0000-4000-8000-000000000002',FORMER='20000000-0000-4000-8000-000000000003';
const ADMIN='20000000-0000-4000-8000-000000000004',ACCOUNTANT='20000000-0000-4000-8000-000000000005',OUTSIDER='20000000-0000-4000-8000-000000000006';
const ZERO='00000000-0000-0000-0000-000000000000';
const FIELDS=['id','ownerId','dealerName','status','sell','moneyUnit','model','plate','make','group','generation','grade','subgrade','year','yearMonth','km','color','fuel','transmission','displacement','vin','registrationFormat','manufactureYearMonth','parkingLocation'];
const sql=()=>fs.readFileSync(path.join(ROOT,'supabase/migrations',MIGRATION),'utf8');
const car=(id,extra={})=>({id,model:'합성 차량',plate:'SYNTHETIC-PLATE',status:'판매중',sell:1234.5678,...extra});
async function createCompanyListingsFixture({apply=true}={}){
 const db=new PGlite();await db.waitReady;
 await db.exec(`
 create role anon;create role authenticated;create role service_role;
 create schema auth;create schema snote_private;
 create table auth.users(id uuid primary key,email_confirmed_at timestamptz default now(),deleted_at timestamptz,is_anonymous boolean default false,banned_until timestamptz);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
 grant usage on schema auth,snote_private to authenticated;
 create table public.zc_companies(id uuid primary key,name text not null);
 create table public.zc_members(user_id uuid primary key references auth.users(id),company_id uuid not null references public.zc_companies(id),active boolean default true,role text not null,display_name text not null);
 create table public.zc_datasets(company_id uuid not null references public.zc_companies(id),dataset text not null,owner_id uuid not null,payload jsonb not null,revision integer default 1,primary key(company_id,dataset,owner_id));
 create table public.zc_customers(id integer primary key,payload jsonb not null);
 create table public.zc_media(id integer primary key,payload jsonb not null);
 create table snote_private.recycle_bin(id bigint generated always as identity primary key,company_id uuid not null,owner_id uuid not null,car_id text not null,kind text not null,restored_at timestamptz);
 alter table public.zc_members enable row level security;
 alter table public.zc_datasets enable row level security;
 alter table public.zc_customers enable row level security;
 alter table public.zc_media enable row level security;
 alter table snote_private.recycle_bin enable row level security;
 create policy own_membership on public.zc_members for select to authenticated using(user_id=auth.uid());
 create policy own_vehicle_dataset on public.zc_datasets for select to authenticated using(owner_id=auth.uid() and exists(select 1 from public.zc_members m where m.user_id=auth.uid() and m.company_id=zc_datasets.company_id and m.active));
 grant select on public.zc_datasets,public.zc_members to authenticated;
 insert into public.zc_customers values(1,'{"private":"SECRET_PRIVATE_CUSTOMER"}');
 insert into public.zc_media values(1,'{"private":"SECRET_PRIVATE_IMAGE_URL"}');
 `);
 await db.query('insert into public.zc_companies values($1,$2),($3,$4)',[COMPANY,'합성 상사',FOREIGN,'다른 합성 상사']);
 for(const [id,company,role,label]of[[OWNER,COMPANY,'dealer','차량 딜러'],[PEER,COMPANY,'dealer','동료 딜러'],[ADMIN,COMPANY,'admin','대표'],[ACCOUNTANT,COMPANY,'accountant','경리'],[OUTSIDER,FOREIGN,'dealer','다른 상사 직원']]){
  await db.query('insert into auth.users(id)values($1)',[id]);await db.query('insert into public.zc_members(user_id,company_id,role,display_name)values($1,$2,$3,$4)',[id,company,role,label]);
 }
 await db.query('insert into auth.users(id)values($1)',[FORMER]);
 async function raw(query,args=[]){await db.exec('reset role');return db.query(query,args);}
 async function actor(id=OWNER,{role='authenticated',anonymous=false,claims={}}={}){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",[id||'',JSON.stringify({sub:id,role,is_anonymous:anonymous,...claims})]);await db.exec('set role '+role);}
 async function call(id=OWNER,company=COMPANY,options={}){await actor(id,options);return(await db.query('select public.snote_company_listings($1)as value',[company])).rows[0].value;}
 async function put(owner,rows,company=COMPANY,dataset='cars'){await raw('insert into public.zc_datasets(company_id,dataset,owner_id,payload)values($1,$2,$3,$4)on conflict(company_id,dataset,owner_id)do update set payload=excluded.payload',[company,dataset,owner,JSON.stringify(rows)]);}
 async function clear(){await raw('truncate public.zc_datasets,snote_private.recycle_bin');}
 async function snapshot(){return(await raw("select jsonb_build_object('datasets',(select coalesce(jsonb_agg(to_jsonb(d)order by company_id,dataset,owner_id),'[]')from public.zc_datasets d),'customers',(select jsonb_agg(to_jsonb(c)order by id)from public.zc_customers c),'media',(select jsonb_agg(to_jsonb(m)order by id)from public.zc_media m),'trash',(select coalesce(jsonb_agg(to_jsonb(r)order by id),'[]')from snote_private.recycle_bin r))as value")).rows[0].value;}
 async function protections(){return(await raw("select jsonb_build_object('tables',(select jsonb_agg(jsonb_build_object('name',n.nspname||'.'||c.relname,'rls',c.relrowsecurity,'acl',c.relacl::text)order by n.nspname,c.relname)from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind='r' and(n.nspname in('public','snote_private'))),'policies',(select coalesce(jsonb_agg(to_jsonb(p)order by schemaname,tablename,policyname),'[]')from pg_policies p))as value")).rows[0].value;}
 if(apply)await db.exec(sql());
 return{db,raw,actor,call,put,clear,snapshot,protections,apply:async()=>{await db.exec('reset role');await db.exec(sql());}};
}

async function run(t){
 const h=await createCompanyListingsFixture({apply:false});const{db}=h;
 const deny=(fn,code='42501',message)=>assert.rejects(fn,e=>e.code===code&&(!message||e.message.includes(message)));
 try{
  const baseline=await h.protections();await h.apply();
  await t.test('projection leaves existing table grants and RLS unchanged and is authenticated read-only',async()=>{
   assert.deepEqual(await h.protections(),baseline);
   const rows=(await h.raw("select n.nspname as schema,p.proname,p.prosecdef,p.proconfig,has_function_privilege('authenticated',p.oid,'execute')as authenticated,has_function_privilege('anon',p.oid,'execute')as anon,has_function_privilege('service_role',p.oid,'execute')as service from pg_proc p join pg_namespace n on n.oid=p.pronamespace where(n.nspname='public' and p.proname='snote_company_listings')or(n.nspname='snote_private' and p.proname='company_listings')order by n.nspname")).rows;
   assert.equal(rows.length,2);for(const row of rows){assert.equal(row.authenticated,true);assert.equal(row.anon,false);assert.equal(row.service,false);assert.deepEqual(row.proconfig,['search_path=""']);assert.equal(row.prosecdef,row.schema==='snote_private');}
   await h.put(PEER,[car('peer')]);await h.actor();assert.equal((await db.query('select count(*)::int as n from public.zc_datasets')).rows[0].n,0);
   await deny(()=>db.query('update public.zc_datasets set payload=\'[]\''));await deny(()=>db.query('select * from public.zc_customers'));await deny(()=>db.query('select * from public.zc_media'));
  });
  await t.test('same-company inventory includes own, colleague, inactive and former owners while ignoring spoofed ownership',async()=>{
   await h.clear();await h.put(OWNER,[car('own',{ownerId:OUTSIDER,dealerName:'SECRET_PRIVATE_SPOOF'})]);await h.put(PEER,[car('peer',{status:'계약중'})]);await h.put(FORMER,[car('former')]);await h.put(OUTSIDER,[car('foreign')],FOREIGN);await h.put(ZERO,[car('sentinel')]);await h.put(OWNER,{secret:'SECRET_PRIVATE_COVER'},COMPANY,'covers');
   const before=await h.snapshot(),result=await h.call();assert.deepEqual(Object.keys(result).sort(),['companyId','complete','vehicles']);assert.equal(result.companyId,COMPANY);assert.equal(result.complete,true);assert.deepEqual(result.vehicles.map(x=>x.id).sort(),['former','own','peer']);
   assert.equal(result.vehicles.find(x=>x.id==='own').ownerId,OWNER);assert.equal(result.vehicles.find(x=>x.id==='own').dealerName,'차량 딜러');assert.equal(result.vehicles.find(x=>x.id==='former').dealerName,'이전 직원');assert.equal(result.vehicles.find(x=>x.id==='peer').status,'계약중');assert.deepEqual(await h.snapshot(),before);
   await h.raw('update public.zc_members set active=false where user_id=$1',[PEER]);assert((await h.call()).vehicles.some(x=>x.id==='peer'));await h.raw('update public.zc_members set active=true where user_id=$1',[PEER]);
   for(const actor of[OWNER,ADMIN,ACCOUNTANT])assert.equal((await h.call(actor)).vehicles.length,3);
   await deny(()=>h.call(OUTSIDER,COMPANY));await deny(()=>h.call(OWNER,FOREIGN));assert.deepEqual((await h.call(OUTSIDER,FOREIGN)).vehicles.map(x=>x.id),['foreign']);
  });
  await t.test('every invocation checks active verified non-anonymous tenant membership and account state',async()=>{
   await deny(()=>h.call(null,COMPANY,{role:'anon'}));await deny(()=>h.call(OWNER,COMPANY,{role:'service_role'}));await deny(()=>h.call(OWNER,COMPANY,{anonymous:true}));await deny(()=>h.call(OWNER,null));
   for(const [column,next,restore]of[['active',false,true],['role','unknown','dealer']]){await h.raw('update public.zc_members set '+column+'=$1 where user_id=$2',[next,OWNER]);await deny(()=>h.call());await h.raw('update public.zc_members set '+column+'=$1 where user_id=$2',[restore,OWNER]);}
   for(const [column,value,restore]of[['banned_until','2099-01-01',null],['deleted_at','2020-01-01',null],['email_confirmed_at',null,'2020-01-01'],['is_anonymous',true,false]]){await h.raw('update auth.users set '+column+'=$1 where id=$2',[value,OWNER]);await deny(()=>h.call());await h.raw('update auth.users set '+column+'=$1 where id=$2',[restore,OWNER]);}
   await h.raw('update public.zc_members set company_id=$1 where user_id=$2',[FOREIGN,OWNER]);await deny(()=>h.call());await h.raw('update public.zc_members set company_id=$1 where user_id=$2',[COMPANY,OWNER]);
  });
  await t.test('only active purchased statuses are projected and current vehicle trash overrides stale copies',async()=>{
   await h.clear();await h.put(OWNER,[car('selling'),car('contract',{status:'계약중'}),car('old-buy',{status:'매입진행'}),car('old-repair',{status:'수리중'}),car('sold',{status:'판매완료'}),car('unknown',{status:'예약'}),car('object-status',{status:{secret:'SECRET_PRIVATE_STATUS'}}),car('trashed'),car('customer-trash'),car('media-trash'),car('restored')]);
   await h.raw("insert into snote_private.recycle_bin(company_id,owner_id,car_id,kind,restored_at)values($1,$2,'trashed','vehicle',null),($1,$2,'customer-trash','customer',null),($1,$2,'media-trash','media',null),($1,$2,'restored','vehicle',now())",[COMPANY,OWNER]);
   const rows=(await h.call()).vehicles;assert.deepEqual(rows.map(x=>x.id).sort(),['contract','customer-trash','media-trash','old-buy','old-repair','restored','selling']);for(const id of['old-buy','old-repair'])assert.equal(rows.find(x=>x.id===id).status,'판매중');
  });
  await t.test('strict scalar allowlist drops private and nested payloads instead of returning whole records or files',async()=>{
   await h.clear();const privateFields={buy:9912345678,purchaseAt:'SECRET_PRIVATE_DATE',costs:{private:'SECRET_PRIVATE_COST'},photo:'SECRET_PRIVATE_PHOTO',registration:'SECRET_PRIVATE_REG',inspection1:'SECRET_PRIVATE_INSPECTION',vehicleMemo:'SECRET_PRIVATE_MEMO',customer:'SECRET_PRIVATE_CUSTOMER',incomeSettlement:'SECRET_PRIVATE_SETTLEMENT',inventoryLoan:88,inventoryLender:'SECRET_PRIVATE_LENDER',createdAt:'SECRET_PRIVATE_CREATED',soldAt:'SECRET_PRIVATE_SOLD'};
   const nested=Object.fromEntries(FIELDS.filter(k=>!['id','ownerId','dealerName','status','sell','moneyUnit'].includes(k)).map(k=>[k,{private:'SECRET_PRIVATE_NESTED'}]));await h.put(OWNER,[car('private',{...privateFields,year:2022,yearMonth:'2022-03',km:12345,displacement:1998}),car('nested',{...nested,sell:{private:'SECRET_PRIVATE_PRICE'}}),car('invalid',{year:'2023\n',yearMonth:'2023-13',manufactureYearMonth:'2023-00',km:'-1',plate:'a'.repeat(31),model:'a'.repeat(201),color:'bad\ncolor'})]);
   await h.put(PEER,[car(' '.repeat(201)+'padded'),car(''),car('bad\ncontrol'),car({private:'SECRET_PRIVATE_ID'}),null,[],car('brand',{brand:'BMW',manufacturer:'wrong'}),car('make',{make:'현대',brand:'wrong'}),car('bad-brand',{brand:{private:'SECRET_PRIVATE_BRAND'},manufacturer:['SECRET_PRIVATE_MANUFACTURER']}),car('manufacturer',{make:'',brand:'',manufacturer:'기아'})]);
   const result=await h.call();assert.equal(result.vehicles.length,7);assert.equal(JSON.stringify(result).includes('SECRET_PRIVATE_'),false);for(const row of result.vehicles)assert.deepEqual(Object.keys(row).sort(),FIELDS.slice().sort());
   for(const[id,make]of[['brand','BMW'],['make','현대'],['bad-brand',''],['manufacturer','기아']])assert.equal(result.vehicles.find(x=>x.id===id).make,make);
   const p=result.vehicles.find(x=>x.id==='private');assert.equal(p.year,'2022');assert.equal(p.km,'12345');assert.equal(p.displacement,'1998');assert.equal(p.sell,12345678);
   const n=result.vehicles.find(x=>x.id==='nested');for(const key of Object.keys(n))if(!['id','ownerId','dealerName','status','moneyUnit','sell'].includes(key))assert.equal(n[key],'');assert.equal(n.sell,null);
   const invalid=result.vehicles.find(x=>x.id==='invalid');for(const key of['yearMonth','manufactureYearMonth','km','plate','model','color'])assert.equal(invalid[key],'');
  });
  await t.test('sale expected price converts legacy units exactly and rejects malformed negative fractional or unsafe amounts',async()=>{
   await h.clear();const cases=[['legacy',1234.5678,undefined,12345678],['round',0.00005,undefined,1],['krw',12345678,'KRW',12345678],['zero',0,'KRW',0],['exp','1e3',undefined,10000000],['negative',-1,undefined,null],['bad','NaN',undefined,null],['huge','999999999999999999999999999','KRW',null],['fraction',1.25,'KRW',null],['unit',123,{private:'SECRET_PRIVATE_UNIT'},null],['unknown-unit',123,'unknown',null],['array',[123],undefined,null],['object',{buy:123},undefined,null],['overflow','1e99',undefined,null]];
   await h.put(OWNER,cases.map(([id,sell,moneyUnit])=>car(id,{sell,...(moneyUnit===undefined?{}:{moneyUnit})})));const rows=(await h.call()).vehicles;for(const[id,,,expected]of cases){const row=rows.find(x=>x.id===id);assert.equal(row.sell,expected,id);assert.equal(row.moneyUnit,'KRW');}
  });
  await t.test('owner-qualified duplicate ids remain distinct but same-owner ambiguity fails the entire read',async()=>{
   await h.clear();await h.put(OWNER,[car('same')]);await h.put(PEER,[car('same')]);const result=await h.call();assert.equal(result.vehicles.length,2);assert.deepEqual(new Set(result.vehicles.map(x=>x.ownerId)),new Set([OWNER,PEER]));
   await h.raw("insert into snote_private.recycle_bin(company_id,owner_id,car_id,kind)values($1,$2,'same','vehicle')",[COMPANY,OWNER]);const surviving=(await h.call()).vehicles;assert.equal(surviving.length,1);assert.equal(surviving[0].ownerId,PEER);await h.raw('truncate snote_private.recycle_bin');
   await h.put(OWNER,[car('same'),car('same')]);await deny(()=>h.call(),'22023','COMPANY_LISTINGS_AMBIGUOUS');
   await h.put(OWNER,{not:'an array'});await deny(()=>h.call(),'22023','COMPANY_LISTINGS_INVALID_DATA');
  });
  await t.test('a company above the explicit bound fails without returning a misleading partial list',async()=>{
   await h.clear();await h.put(OWNER,Array.from({length:5001},(_,i)=>car('large-'+String(i).padStart(4,'0'))));await deny(()=>h.call(),'54000','COMPANY_LISTINGS_TOO_LARGE');await h.put(OWNER,[]);assert.deepEqual((await h.call()).vehicles,[]);
  });
  await t.test('reapply and conservative rollback leave all business rows and existing protections intact',async()=>{
   await h.clear();await h.put(OWNER,[car('preserve')]);const before=await h.snapshot();await h.apply();assert.deepEqual(await h.snapshot(),before);assert.deepEqual(await h.protections(),baseline);assert.equal((await h.call()).vehicles[0].id,'preserve');
   await db.exec('reset role');const rollback=path.join(ROOT,'docs/company-listings-v2385-rollback.sql');assert(fs.existsSync(rollback),'Reviewed rollback SQL must be present');await db.exec(fs.readFileSync(rollback,'utf8'));assert.deepEqual(await h.snapshot(),before);assert.deepEqual(await h.protections(),baseline);await assert.rejects(()=>h.call(),e=>e.code==='42883');await h.apply();assert.equal((await h.call()).vehicles[0].id,'preserve');
  });
 }finally{await db.close();}
}
module.exports={createCompanyListingsFixture,COMPANY,FOREIGN,OWNER,PEER,FORMER,ADMIN,ACCOUNTANT,OUTSIDER,car};
if(require.main===module){const hold=setInterval(()=>{},1000);test('company listings SQL security and compatibility',async t=>{try{await run(t);}finally{clearInterval(hold);}});}
