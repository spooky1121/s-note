'use strict';
// Isolated PostgreSQL fixtures only: no real account, email, image or server mutation.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {fixture}=require('./verified-registration.sql.cjs');
const FILE='20261205123829_dealer_registration_without_documents.sql';
const sql=()=>fs.readFileSync(path.join(__dirname,'../supabase/migrations',FILE),'utf8');
let sequence=0;
function profile(patch={}){const number=String(++sequence).padStart(8,'0');return{kind:'dealer',companyName:'서류 없는 합성 딜러 '+number,businessNumber:'98'+number,representativeName:'합성 대표',businessAddress:'합성시 등록로 2',displayName:'합성 딜러',phone:'010'+number,email:'document-free-'+number+'@example.invalid',...patch};}
async function run(){
 const f=await fixture(),{db,actor,service,raw,app,prepare,upload,ready,user,complete}=f;let passed=0;
 const check=async(name,operation)=>{await operation();passed++;console.log('PASS '+name);};
 const denied=(operation,message)=>assert.rejects(operation,error=>!message||error.message.includes(message));
 try{
  const legacy=await prepare(profile());await upload(legacy);await ready(legacy);
  const legacySnapshot=await app(legacy.id),legacyFiles=await raw("select * from storage.objects where bucket_id='snote-registration-documents' order by name");
  const prepareAcl=(await raw("select proacl::text as acl from pg_proc where oid='snote_private.registration_prepare(uuid,jsonb,jsonb)'::regprocedure"))[0].acl;
  await db.exec(sql());
  await check('migration preserves existing two-document applications, files and private function grants',async()=>{
   assert.deepEqual(await app(legacy.id),legacySnapshot);assert.deepEqual(await raw("select * from storage.objects where bucket_id='snote-registration-documents' order by name"),legacyFiles);
   assert.equal((await raw("select proacl::text as acl from pg_proc where oid='snote_private.registration_prepare(uuid,jsonb,jsonb)'::regprocedure"))[0].acl,prepareAcl);
   const id=await user(legacy);assert.equal((await complete(id)).role,'dealer');
  });
  let fresh,freshUser;
  await check('dealer registers and completes with no documents or Storage rows and cannot claim an admin role',async()=>{
   const filesBefore=(await raw("select count(*)::int as count from storage.objects where bucket_id='snote-registration-documents'"))[0].count;
   fresh=await prepare(profile(),crypto.randomUUID(),[]);assert.deepEqual((await app(fresh.id)).documents,[]);assert.equal((await ready(fresh)).ok,true);
   freshUser=await user(fresh,{patch:{metadata:{snote_registration:{kind:'representative',role:'admin'}}}});
   const result=await complete(freshUser);assert.equal(result.role,'dealer');assert.equal(result.ok,true);
   assert.equal((await raw('select role from public.zc_members where user_id=$1',[freshUser]))[0].role,'dealer');
   assert.equal((await raw("select count(*)::int as count from public.zc_members where company_id=$1 and role='admin'",[result.companyId]))[0].count,0);
   assert.equal((await raw("select count(*)::int as count from storage.objects where bucket_id='snote-registration-documents'"))[0].count,filesBefore);
   assert.deepEqual(await complete(freshUser),result);
  });
  await check('representative still requires both existing immutable image manifests and stored files',async()=>{
   for(const documents of [[],[legacy.documents[0]],{}])await denied(()=>prepare(profile({kind:'representative'}),crypto.randomUUID(),documents),'VALIDATION_ERROR');
   const representative=await prepare(profile({kind:'representative'}));await denied(()=>ready(representative),'REGISTRATION_DOCUMENTS_REQUIRED');
   await upload(representative);await ready(representative);assert.equal((await complete(await user(representative))).role,'admin');
  });
  await check('zero-document exception rejects partial manifests, unknown kinds, null IDs and forged table kinds',async()=>{
   for(const documents of [[legacy.documents[0]],{},null])await denied(()=>prepare(profile(),crypto.randomUUID(),documents),'VALIDATION_ERROR');
   await denied(()=>prepare(profile({kind:'accountant'}),crypto.randomUUID(),[]),'VALIDATION_ERROR');
   await denied(()=>prepare(profile(),null,[]),'VALIDATION_ERROR');
   for(const nextProfile of [{kind:'representative'},{kind:'unknown'},{}])await denied(()=>raw('update snote_private.registration_applications set profile=$2 where id=$1',[fresh.id,JSON.stringify(nextProfile)]),'registration_applications_documents_check');
   assert.equal((await app(fresh.id)).profile.kind,'dealer');
  });
  await check('duplicate company, business and contact guards still apply without files',async()=>{
   for(const patch of [{companyName:fresh.profile.companyName},{businessNumber:fresh.profile.businessNumber}])await denied(()=>prepare(profile(patch),crypto.randomUUID(),[]),'COMPANY_EXISTS');
   for(const patch of [{email:fresh.profile.email},{phone:fresh.profile.phone}])await denied(()=>prepare(profile(patch),crypto.randomUUID(),[]),'CONTACT_EXISTS');
  });
  await check('only the service can prepare; an unverified dealer cannot complete a document-free claim',async()=>{
   const pending=await prepare(profile(),crypto.randomUUID(),[]);await ready(pending);const id=await user(pending,{confirmed:false});await denied(()=>complete(id),'AUTH_REQUIRED');
   for(const role of ['anon','authenticated']){await actor(role==='authenticated'?freshUser:null,role);await denied(()=>db.query('select public.snote_registration_prepare($1,$2,$3)',[crypto.randomUUID(),JSON.stringify(profile()),'[]']));}
   assert.equal((await app(pending.id)).stage,'pending_auth');
  });
  await check('empty manifest retries are idempotent while replacement evidence or edited profiles conflict',async()=>{
   const item=await prepare(profile(),crypto.randomUUID(),[]);
   assert.equal((await service('snote_registration_prepare',{p_id:item.id,p_profile:item.profile,p_documents:[]})).ok,true);
   await denied(()=>service('snote_registration_prepare',{p_id:item.id,p_profile:{...item.profile,displayName:'다른 이름'},p_documents:[]}),'REGISTRATION_CONFLICT');
  });
  await check('migration reapplication preserves document-free and legacy applications, memberships and evidence',async()=>{
   const snapshots={applications:await raw('select * from snote_private.registration_applications order by id'),members:await raw('select * from public.zc_members order by user_id'),files:await raw("select * from storage.objects where bucket_id='snote-registration-documents' order by name")};
   await db.exec(sql());assert.deepEqual(await raw('select * from snote_private.registration_applications order by id'),snapshots.applications);assert.deepEqual(await raw('select * from public.zc_members order by user_id'),snapshots.members);assert.deepEqual(await raw("select * from storage.objects where bucket_id='snote-registration-documents' order by name"),snapshots.files);
  });
  console.log(JSON.stringify({passed,failed:0,migration:FILE,syntheticOnly:true,productionMutations:0}));
 }finally{await db.close();}
}
if(require.main===module)run().catch(error=>{console.error(JSON.stringify({message:error.message,code:error.code,where:error.where,stack:error.stack?.split('\n').slice(0,5)}));process.exitCode=1;});
