'use strict';
// Actual PostgreSQL routines and existing session/URI helpers, synthetic data only.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const{test}=require('node:test');
const{createCompanyListingsFixture,COMPANY,FOREIGN,OWNER,PEER,FORMER,ADMIN,ACCOUNTANT,OUTSIDER}=require('./company-listings.sql.test.cjs');
const ROOT=path.resolve(__dirname,'..'),FILE='20261218063512_company_listing_thumbnails.sql';
const CAR='thumbnail-vehicle-한글/A',OTHER='different-vehicle';
const SESSION=id=>'30000000-0000-4000-8000-'+id.slice(-12);
const sql=()=>fs.readFileSync(path.join(ROOT,'supabase/migrations',FILE),'utf8');
function definition(file,name){const source=fs.readFileSync(path.join(ROOT,'supabase/migrations',file),'utf8'),needle=new RegExp('create\\s+(?:or\\s+replace\\s+)?function\\s+'+name.replace(/[.]/g,'\\.')+'\\s*\\(','i'),start=source.search(needle);assert(start>=0,name);const tail=source.slice(start),open=/\bas\s+(\$[A-Za-z_]*\$)/i.exec(tail);assert(open,name);const finish=tail.indexOf(open[1],open.index+open[0].length);assert(finish>=0,name);return tail.slice(0,finish+open[1].length+1);}
const HELPERS=[['20261107013019_platform_operator_console.sql','snote_operator_private.claim_session'],['20261114073939_remove_single_active_account_session.sql','snote_operator_private.verified_session'],['20261106113557_scoped_recycle_bin.sql','snote_private.recycle_uri_component']];
async function createThumbnailFixture({apply=true}={}){
 const h=await createCompanyListingsFixture({apply:false}),{db}=h;
 await db.exec(`
 alter table auth.users add column email text;
 update auth.users set email=id::text||'@example.invalid';
 create table auth.sessions(id uuid primary key,user_id uuid not null references auth.users(id),created_at timestamptz default now(),ip inet,user_agent text,not_after timestamptz);
 create schema snote_operator_private;revoke all on schema snote_operator_private from public,anon,authenticated,service_role;
 create table snote_operator_private.account_state(user_id uuid primary key,archived boolean not null default false);
 create table snote_operator_private.company_state(company_id uuid primary key,archived boolean not null default false);
 grant usage on schema snote_private to service_role;
 alter table snote_private.recycle_bin add column snapshot jsonb not null default '{}';
 drop table public.zc_media;
 create table public.zc_media(company_id uuid not null,owner_id uuid not null,id text not null,car_id text not null,file_path text not null unique,original_name text not null default 'PRIVATE_ORIGINAL_NAME',mime_type text not null,file_size bigint not null,group_name text not null,meta jsonb default '{}',created_at timestamptz default now(),primary key(company_id,owner_id,id));
 alter table public.zc_media enable row level security;
 grant select on public.zc_media to authenticated;
 create policy own_media on public.zc_media for select to authenticated using(owner_id=auth.uid());
 create schema storage;
 create table storage.objects(bucket_id text not null,name text not null,owner_id text,metadata jsonb,primary key(bucket_id,name));
 alter table storage.objects enable row level security;
 grant usage on schema storage to authenticated;grant select on storage.objects to authenticated;
 create policy own_storage on storage.objects for select to authenticated using(owner_id=auth.uid()::text);
 `);
 for(const[file,name]of HELPERS)await db.exec(definition(file,name));
 async function addSession(id=OWNER){await h.raw('insert into auth.sessions(id,user_id,created_at,ip,user_agent)values($1,$2,$3,$4,$5)on conflict(id)do update set not_after=null',[SESSION(id),id,'2026-01-01T00:00:00Z','127.0.0.1','Synthetic browser']);}
 for(const id of[OWNER,PEER,FORMER,ADMIN,ACCOUNTANT,OUTSIDER])await addSession(id);
 async function context(id=OWNER,company=COMPANY,options={}){await h.actor(id,{...options,claims:{session_id:SESSION(id||OWNER),...(options.claims||{})}});return(await db.query('select public.snote_company_listing_thumbnail_context($1)as value',[company])).rows[0].value;}
 async function pointer({actor=OWNER,session=SESSION(actor),company=COMPANY,owner=OWNER,id=CAR,role='service_role',claims={}}={}){await h.actor(null,{role,claims:{role,...claims}});return(await db.query('select public.snote_company_listing_thumbnail_pointer($1,$2,$3,$4,$5)as value',[actor,session,company,owner,id])).rows[0].value;}
 async function documents({actor=OWNER,company=COMPANY,owner=OWNER,id=CAR,role='authenticated',claims={}}={}){await h.actor(actor,{role,claims:{session_id:SESSION(actor||OWNER),...claims}});return(await db.query('select public.snote_company_listing_documents($1,$2,$3)as value',[company,owner,id])).rows[0].value;}
 async function documentPointer({actor=OWNER,session=SESSION(actor),company=COMPANY,owner=OWNER,id=CAR,kind='registration',role='service_role',claims={}}={}){await h.actor(null,{role,claims:{role,...claims}});return(await db.query('select public.snote_company_listing_document_pointer($1,$2,$3,$4,$5,$6)as value',[actor,session,company,owner,id,kind])).rows[0].value;}
 async function clear(){await h.raw('truncate public.zc_datasets,public.zc_media,storage.objects,snote_private.recycle_bin');await h.put(OWNER,[{id:CAR,status:'판매중',model:'합성 차량'}]);}
 async function media({id='photo-main',uploader=OWNER,car=CAR,company=COMPANY,mime='image/jpeg',size=123,group='photos',created='2026-01-02T03:04:05Z',stored=true,metadata,bucket='zc-vehicle-private',filePath}={}){const ext=({'image/jpeg':'jpg','image/png':'png','image/webp':'webp'})[mime]||'jpg',pathname=filePath??[company,uploader,encodeURIComponent(car),encodeURIComponent(id)+'.'+ext].join('/');await h.raw('insert into public.zc_media(company_id,owner_id,id,car_id,file_path,mime_type,file_size,group_name,created_at)values($1,$2,$3,$4,$5,$6,$7,$8,$9)',[company,uploader,id,car,pathname,mime,size,group,created]);if(stored)await h.raw('insert into storage.objects(bucket_id,name,owner_id,metadata)values($1,$2,$3,$4)',[bucket,pathname,uploader,JSON.stringify(metadata===undefined?{mimetype:mime,size}:metadata)]);return{id,uploader,path:pathname,mime,size,created};}
 async function cover(value,owner=OWNER){await h.put(owner,{[CAR]:value},COMPANY,'covers');}
 async function protection(){return(await h.raw("select jsonb_build_object('tables',(select jsonb_agg(jsonb_build_object('name',n.nspname||'.'||c.relname,'rls',c.relrowsecurity,'acl',c.relacl::text)order by n.nspname,c.relname)from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind='r' and n.nspname in('public','snote_private','snote_operator_private','storage','auth')),'policies',(select coalesce(jsonb_agg(to_jsonb(p)order by schemaname,tablename,policyname),'[]')from pg_policies p),'storageAcl',(select nspacl::text from pg_namespace where nspname='storage'))as value")).rows[0].value;}
 async function snapshot(){return(await h.raw("select jsonb_build_object('datasets',(select coalesce(jsonb_agg(to_jsonb(d)order by company_id,dataset,owner_id),'[]')from public.zc_datasets d),'customers',(select jsonb_agg(to_jsonb(c)order by id)from public.zc_customers c),'media',(select coalesce(jsonb_agg(to_jsonb(m)order by company_id,owner_id,id),'[]')from public.zc_media m),'storage',(select coalesce(jsonb_agg(to_jsonb(o)order by bucket_id,name),'[]')from storage.objects o),'trash',(select coalesce(jsonb_agg(to_jsonb(r)order by id),'[]')from snote_private.recycle_bin r))as value")).rows[0].value;}
 async function applySql(){await db.exec('reset role');await db.exec(sql());}
 if(apply)await applySql();return{...h,context,pointer,documents,documentPointer,clear,media,cover,addSession,protection,snapshot,apply:applySql};
}
async function run(t){
 const h=await createThumbnailFixture({apply:false}),{db}=h;const deny=(fn,code='42501')=>assert.rejects(fn,e=>e.code===code);
 try{
  const beforeProtection=await h.protection();await h.apply();
  await t.test('new wrappers enforce authenticated context and service-only pointer without changing table or Storage access',async()=>{
   assert.deepEqual(await h.protection(),beforeProtection);
   const rows=(await h.raw("select n.nspname as schema,p.proname,p.prosecdef,p.proconfig,has_function_privilege('authenticated',p.oid,'execute')as authenticated,has_function_privilege('anon',p.oid,'execute')as anon,has_function_privilege('service_role',p.oid,'execute')as service from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in('snote_company_listing_thumbnail_context','snote_company_listing_thumbnail_pointer')order by p.proname")).rows;
   assert.equal(rows.length,2);for(const row of rows){assert.equal(row.prosecdef,false);assert.deepEqual(row.proconfig,['search_path=""']);assert.equal(row.anon,false);assert.equal(row.authenticated,row.proname.endsWith('_context'));assert.equal(row.service,row.proname.endsWith('_pointer'));}
   await deny(()=>h.context(OWNER,COMPANY,{role:'service_role'}));await deny(()=>h.context(null,COMPANY,{role:'anon'}));await deny(()=>h.pointer({role:'authenticated'}));await deny(()=>h.pointer({role:'anon'}));
   await h.actor(OWNER);await deny(()=>db.query('select * from snote_operator_private.account_state'));await deny(()=>db.query('select * from auth.sessions'));
  });
  await t.test('context derives actor and live session from JWT and rechecks account, membership, tenant and archives',async()=>{
   for(const actor of[OWNER,ADMIN,ACCOUNTANT])assert.deepEqual(await h.context(actor),{ok:true,companyId:COMPANY,actorId:actor,sessionId:SESSION(actor)});
   await deny(()=>h.context(OUTSIDER));await deny(()=>h.context(OWNER,FOREIGN));await deny(()=>h.context(OWNER,COMPANY,{anonymous:true}));await deny(()=>h.context(OWNER,COMPANY,{claims:{session_id:null}}));await deny(()=>h.context(OWNER,COMPANY,{claims:{session_id:'invalid'}}));await deny(()=>h.context(OWNER,COMPANY,{claims:{session_id:SESSION(PEER)}}));
   for(const[column,value,restore]of[['banned_until','2099-01-01',null],['deleted_at','2020-01-01',null],['email_confirmed_at',null,'2020-01-01'],['is_anonymous',true,false]]){await h.raw('update auth.users set '+column+'=$1 where id=$2',[value,OWNER]);await deny(()=>h.context());await h.raw('update auth.users set '+column+'=$1 where id=$2',[restore,OWNER]);}
   for(const[column,value,restore]of[['active',false,true],['role','unknown','dealer']]){await h.raw('update public.zc_members set '+column+'=$1 where user_id=$2',[value,OWNER]);await deny(()=>h.context());await h.raw('update public.zc_members set '+column+'=$1 where user_id=$2',[restore,OWNER]);}
   await h.raw('update auth.sessions set not_after=$1 where id=$2',['2020-01-01',SESSION(OWNER)]);await deny(()=>h.context());await h.addSession();
   await h.raw('insert into snote_operator_private.account_state values($1,true)',[OWNER]);await deny(()=>h.context());await h.raw('delete from snote_operator_private.account_state');
   await h.raw('insert into snote_operator_private.company_state values($1,true)',[COMPANY]);await deny(()=>h.context());await h.raw('delete from snote_operator_private.company_state');
  });
  await t.test('canonical photos cover wins and fallback selects deterministic first photo without exposing unrelated metadata',async()=>{
   await h.clear();const first=await h.media({id:'a-first',created:'2026-01-01T00:00:00Z'}),preferred=await h.media({id:'z-cover',created:'2026-02-01T00:00:00Z'});await h.cover(preferred.id);const before=await h.snapshot(),result=await h.pointer();assert.deepEqual(Object.keys(result).sort(),['ok','companyId','ownerId','id','photo'].sort());assert.equal(result.ok,true);assert.equal(result.companyId,COMPANY);assert.equal(result.ownerId,OWNER);assert.equal(result.id,CAR);assert.equal(result.photo.mediaId,preferred.id);assert.deepEqual(Object.keys(result.photo).sort(),['mediaId','mediaOwnerId','path','mimeType','size','createdAt'].sort());assert.equal(result.photo.path,preferred.path);assert.equal(Date.parse(result.photo.createdAt),Date.parse(preferred.created));assert.equal(JSON.stringify(result).includes('PRIVATE_ORIGINAL_NAME'),false);assert.deepEqual(await h.snapshot(),before);
   for(const cover of['not-present',{id:preferred.id},[preferred.id],null,'data:image/jpeg;base64,AAAA']){await h.cover(cover);assert.equal((await h.pointer()).photo.mediaId,first.id);}
  });
  await t.test('registration and inspection cover pointers never become thumbnails and no-photo vehicles remain valid',async()=>{
   for(const group of['registration','inspection1','inspection2']){await h.clear();await h.media({id:'document',group,created:'2025-01-01'});await h.cover('document');assert.equal((await h.pointer()).photo,null);const fallback=await h.media({id:'photo-fallback'});assert.equal((await h.pointer()).photo.mediaId,fallback.id);}
   await h.clear();assert.equal((await h.pointer()).photo,null);
  });
  await t.test('uploader ownership supports valid admin uploads without trusting a forged vehicle-owner path',async()=>{
   await h.clear();const uploaded=await h.media({id:'admin 한글/사진',uploader:ADMIN});await h.cover(uploaded.id);const p=(await h.pointer()).photo;assert.equal(p.mediaOwnerId,ADMIN);assert.equal(p.path,uploaded.path);assert(p.path.includes(encodeURIComponent('admin 한글/사진')));
   await h.clear();await h.media({id:'forged-admin',uploader:ADMIN,filePath:[COMPANY,OWNER,encodeURIComponent(CAR),'forged-admin.jpg'].join('/')});assert.equal((await h.pointer()).photo,null);
  });
  await t.test('bad paths, missing Storage objects, document types and mismatching Storage metadata cannot be selected',async()=>{
   const cases=[{stored:false},{bucket:'different-bucket'},{mime:'application/pdf'},{group:'modelPhoto'},{size:0},{size:10485761},{metadata:{mimetype:'image/png',size:123}},{metadata:{mimetype:'image/jpeg',size:124}},{metadata:{mimetype:{private:'SECRET'},size:123}},{metadata:{mimetype:'image/jpeg',size:'123'}},{filePath:[FOREIGN,OWNER,encodeURIComponent(CAR),'bad.jpg'].join('/')},{filePath:[COMPANY,OWNER,encodeURIComponent(OTHER),'bad.jpg'].join('/')},{filePath:[COMPANY,OWNER,CAR,'bad.jpg'].join('/')},{filePath:[COMPANY,OWNER,encodeURIComponent(CAR),'bad.png'].join('/')}];
   for(const options of cases){await h.clear();await h.media({id:'bad',...options});await h.cover('bad');assert.equal((await h.pointer()).photo,null,JSON.stringify(options));}
   for(const mime of['image/jpeg','image/png','image/webp'])for(const metadata of[null,{}, {mimetype:null,size:null}]){await h.clear();await h.media({id:'valid',mime,metadata});assert.equal((await h.pointer()).photo.mimeType,mime);}
   await h.clear();await h.media({id:'foreign',company:FOREIGN,car:CAR});await h.media({id:'different-car',car:OTHER});assert.equal((await h.pointer()).photo,null);
  });
  await t.test('ambiguous media ids are skipped and an unambiguous fallback is returned',async()=>{
   await h.clear();await h.media({id:'duplicate',uploader:OWNER});await h.media({id:'duplicate',uploader:ADMIN});await h.cover('duplicate');assert.equal((await h.pointer()).photo,null);await h.media({id:'fallback'});assert.equal((await h.pointer()).photo.mediaId,'fallback');
  });
  await t.test('a company-wide duplicate vehicle id including sold vehicles has no provable photo association',async()=>{
   await h.clear();await h.media();await h.put(PEER,[{id:CAR,status:'판매완료'}]);assert.equal((await h.pointer()).photo,null);assert.equal((await h.pointer({owner:PEER})).photo,null);
   await h.put(PEER,[]);await h.put(OWNER,[{id:CAR,status:'판매중'},{id:CAR,status:'계약중'}]);assert.equal((await h.pointer()).photo,null);
   await h.put(OWNER,[{id:CAR,status:'판매중'}]);await h.put(OUTSIDER,[{id:CAR,status:'판매중'}],FOREIGN);assert((await h.pointer()).photo);assert.equal((await h.pointer({owner:OUTSIDER})).photo,null);
   for(const status of['판매완료','unknown',null]){await h.put(OWNER,[{id:CAR,status}]);assert.equal((await h.pointer()).photo,null);}
   for(const status of['판매중','계약중','매입진행','수리중']){await h.put(OWNER,[{id:CAR,status}]);assert((await h.pointer()).photo);}
  });
  await t.test('vehicle and media trash shadows reject stale copies while customer or restored trash does not',async()=>{
   await h.clear();const photo=await h.media();const trash=async(kind,snapshot={},restored=null,owner=OWNER)=>h.raw('insert into snote_private.recycle_bin(company_id,owner_id,car_id,kind,snapshot,restored_at)values($1,$2,$3,$4,$5,$6)',[COMPANY,owner,CAR,kind,JSON.stringify(snapshot),restored]);
   await trash('vehicle');assert.equal((await h.pointer()).photo,null);await h.raw('truncate snote_private.recycle_bin');
   await trash('customer');assert((await h.pointer()).photo);await h.raw('truncate snote_private.recycle_bin');
   await trash('media',{media:{file_path:photo.path}});assert.equal((await h.pointer()).photo,null);await h.raw('truncate snote_private.recycle_bin');
   await trash('media',{media:{owner_id:OWNER,id:photo.id}});assert.equal((await h.pointer()).photo,null);await h.raw('truncate snote_private.recycle_bin');
   await trash('media',{media:{owner_id:ADMIN,id:photo.id}});assert((await h.pointer()).photo);await h.raw('truncate snote_private.recycle_bin');
   await trash('media',{media:{file_path:photo.path}},'2026-01-01');assert((await h.pointer()).photo);
  });
  await t.test('server reads recheck session, account and membership changes after an earlier successful context',async()=>{
   await h.clear();await h.media();const ctx=await h.context();assert((await h.pointer({actor:ctx.actorId,session:ctx.sessionId})).photo);
   await h.raw('delete from auth.sessions where id=$1',[ctx.sessionId]);await deny(()=>h.pointer({actor:ctx.actorId,session:ctx.sessionId}));await h.addSession();
   await h.raw('update public.zc_members set active=false where user_id=$1',[OWNER]);await deny(()=>h.pointer());await h.raw('update public.zc_members set active=true where user_id=$1',[OWNER]);
   await h.raw('update public.zc_members set company_id=$1 where user_id=$2',[FOREIGN,OWNER]);await deny(()=>h.pointer());await h.raw('update public.zc_members set company_id=$1 where user_id=$2',[COMPANY,OWNER]);
   await h.raw('insert into snote_operator_private.account_state values($1,true)',[OWNER]);await deny(()=>h.pointer());await h.raw('delete from snote_operator_private.account_state');
   await h.raw('insert into snote_operator_private.company_state values($1,true)',[COMPANY]);await deny(()=>h.pointer());await h.raw('delete from snote_operator_private.company_state');
   await deny(()=>h.pointer({actor:OUTSIDER,session:SESSION(OUTSIDER)}));await deny(()=>h.pointer({session:SESSION(PEER)}));
   for(const actor of[ADMIN,ACCOUNTANT])assert((await h.pointer({actor})).photo);
   for(const id of['','..','.',null,'x'.repeat(201),'bad\n'])await deny(()=>h.pointer({id}),'22023');await deny(()=>h.pointer({owner:null}),'22023');
  });
  await t.test('document availability returns only the three permitted kinds and never a path or original name',async()=>{
   await h.clear();await h.media({id:'registration-doc',group:'registration'});await h.media({id:'inspection-two',group:'inspection2'});await h.media({id:'ordinary-photo'});const before=await h.snapshot();
   for(const actor of[OWNER,ADMIN,ACCOUNTANT]){const result=await h.documents({actor});assert.deepEqual(result,{companyId:COMPANY,ownerId:OWNER,id:CAR,kinds:['registration','inspection2']});assert.equal(JSON.stringify(result).includes('path'),false);assert.equal(JSON.stringify(result).includes('PRIVATE_ORIGINAL_NAME'),false);}
   assert.deepEqual(await h.snapshot(),before);assert.deepEqual((await h.documents({owner:PEER})).kinds,[]);assert.deepEqual((await h.documents({id:OTHER})).kinds,[]);await h.media({id:'inspection-one',group:'inspection1'});assert.deepEqual((await h.documents()).kinds,['registration','inspection1','inspection2']);
   await deny(()=>h.documents({actor:OUTSIDER}));await deny(()=>h.documents({company:FOREIGN}));await deny(()=>h.documents({claims:{session_id:SESSION(PEER)}}));await deny(()=>h.documents({role:'service_role'}));await deny(()=>h.documents({actor:null,role:'anon'}));
   for(const id of['','..',null,'x'.repeat(201)])await deny(()=>h.documents({id}),'22023');await deny(()=>h.documents({owner:null}),'22023');
  });
  await t.test('document pointers are service-only and the shared resolver cannot be directly invoked for arbitrary groups',async()=>{
   const rows=(await h.raw("select p.proname,p.prosecdef,has_function_privilege('authenticated',p.oid,'execute')as authenticated,has_function_privilege('anon',p.oid,'execute')as anon,has_function_privilege('service_role',p.oid,'execute')as service from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in('snote_company_listing_documents','snote_company_listing_document_pointer')order by p.proname")).rows;
   assert.equal(rows.length,2);for(const row of rows){assert.equal(row.prosecdef,false);assert.equal(row.anon,false);assert.equal(row.authenticated,row.proname==='snote_company_listing_documents');assert.equal(row.service,row.proname==='snote_company_listing_document_pointer');}
   await deny(()=>h.documentPointer({role:'authenticated'}));await deny(()=>h.documentPointer({role:'anon'}));for(const kind of['photos','modelPhoto','companyStamp','../registration','',null,'registration inspection1'])await deny(()=>h.documentPointer({kind}),'22023');
   for(const role of['authenticated','service_role']){await h.actor(null,{role,claims:{role}});await deny(()=>db.query("select snote_private.company_listing_image_pointer($1,$2,$3,$4,$5,'photos')",[OWNER,SESSION(OWNER),COMPANY,OWNER,CAR]));}
   await deny(()=>h.documentPointer({actor:OUTSIDER,session:SESSION(OUTSIDER)}));await deny(()=>h.documentPointer({company:FOREIGN}));await deny(()=>h.documentPointer({session:SESSION(PEER)}));
  });
  await t.test('documents select the latest valid image of the chosen kind while thumbnail selection remains photos-only',async()=>{
   await h.clear();const old=await h.media({id:'old-registration',group:'registration',created:'2026-01-01'}),latest=await h.media({id:'latest-registration',uploader:ADMIN,group:'registration',mime:'image/png',created:'2026-02-01'});await h.media({id:'inspection-page-one',group:'inspection1',created:'2026-03-01'});await h.cover(old.id);
   const result=await h.documentPointer();assert.deepEqual(Object.keys(result).sort(),['ok','companyId','ownerId','id','kind','photo'].sort());assert.equal(result.kind,'registration');assert.equal(result.photo.mediaId,latest.id);assert.equal(result.photo.mediaOwnerId,ADMIN);assert.equal(result.photo.path,latest.path);assert.equal(result.photo.mimeType,'image/png');assert.equal((await h.documentPointer({kind:'inspection1'})).photo.mediaId,'inspection-page-one');assert.equal((await h.documentPointer({kind:'inspection2'})).photo,null);assert.equal((await h.pointer()).photo,null);
   await h.media({id:'regular-cover-photo'});assert.equal((await h.pointer()).photo.mediaId,'regular-cover-photo');assert.equal((await h.documentPointer()).photo.mediaId,latest.id);
   await h.media({id:'a-tied-registration',group:'registration',created:'2026-02-01'});assert.equal((await h.documentPointer()).photo.mediaId,'a-tied-registration');
  });
  await t.test('document availability and image reads share canonical Storage, ambiguity, trash and revocation protections',async()=>{
   await h.clear();const doc=await h.media({id:'document-main',group:'registration'});assert.deepEqual((await h.documents()).kinds,['registration']);
   await h.raw("insert into snote_private.recycle_bin(company_id,owner_id,car_id,kind,snapshot)values($1,$2,$3,'media',$4)",[COMPANY,OWNER,CAR,JSON.stringify({media:{file_path:doc.path}})]);assert.deepEqual((await h.documents()).kinds,[]);assert.equal((await h.documentPointer()).photo,null);await h.raw('truncate snote_private.recycle_bin');
   await h.raw('delete from storage.objects');assert.deepEqual((await h.documents()).kinds,[]);assert.equal((await h.documentPointer()).photo,null);
   await h.clear();await h.media({id:'bad-metadata-doc',group:'inspection2',metadata:{mimetype:'image/png',size:123}});await h.media({id:'wrong-path-doc',group:'inspection1',filePath:[FOREIGN,OWNER,encodeURIComponent(CAR),'wrong-path-doc.jpg'].join('/')});assert.deepEqual((await h.documents()).kinds,[]);
   await h.clear();await h.media({id:'duplicate-doc',group:'registration'});await h.media({id:'duplicate-doc',group:'registration',uploader:ADMIN});assert.deepEqual((await h.documents()).kinds,[]);assert.equal((await h.documentPointer()).photo,null);
   await h.clear();await h.media({id:'good-doc',group:'registration'});await h.put(PEER,[{id:CAR,status:'판매완료'}]);assert.deepEqual((await h.documents()).kinds,[]);assert.equal((await h.documentPointer()).photo,null);await h.put(PEER,[]);
   const first=await h.documents();assert.deepEqual(first.kinds,['registration']);await h.raw('update public.zc_members set active=false where user_id=$1',[OWNER]);await deny(()=>h.documents());await deny(()=>h.documentPointer());await h.raw('update public.zc_members set active=true where user_id=$1',[OWNER]);
   await h.raw('delete from auth.sessions where id=$1',[SESSION(OWNER)]);await deny(()=>h.documents());await deny(()=>h.documentPointer());await h.addSession();
   await h.raw('update auth.users set banned_until=$1 where id=$2',['2099-01-01',OWNER]);await deny(()=>h.documents());await deny(()=>h.documentPointer());await h.raw('update auth.users set banned_until=null where id=$1',[OWNER]);
  });
  await t.test('reapplication and rollback preserve business records and every preexisting RLS/Storage permission',async()=>{
   await h.clear();await h.media();const before=await h.snapshot();await h.apply();assert.deepEqual(await h.snapshot(),before);assert.deepEqual(await h.protection(),beforeProtection);assert((await h.pointer()).photo);
   const rollback=path.join(ROOT,'docs/company-listing-thumbnails-v2386-rollback.sql');assert(fs.existsSync(rollback),'Reviewed rollback SQL must exist');await db.exec('reset role');await db.exec(fs.readFileSync(rollback,'utf8'));assert.deepEqual(await h.snapshot(),before);assert.deepEqual(await h.protection(),beforeProtection);await assert.rejects(()=>h.context(),e=>e.code==='42883');await assert.rejects(()=>h.documents(),e=>e.code==='42883');await assert.rejects(()=>h.documentPointer(),e=>e.code==='42883');await h.apply();assert((await h.pointer()).photo);
  });
 }finally{await db.close();}
}
module.exports={createThumbnailFixture,COMPANY,FOREIGN,OWNER,PEER,FORMER,ADMIN,ACCOUNTANT,OUTSIDER,CAR,SESSION};
if(require.main===module){const hold=setInterval(()=>{},1000);test('company listing thumbnail SQL security and compatibility',async t=>{try{await run(t);}finally{clearInterval(hold);}});}
