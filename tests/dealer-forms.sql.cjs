'use strict';
// Synthetic actors and Storage metadata in isolated PostgreSQL; no hosted reads.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{randomUUID,createHash}=require('node:crypto');
const {createSchedulerFixture,COMPANY,FOREIGN,OWNER,ADMIN,ACCOUNTANT,OUTSIDER,INACTIVE,OP}=require('./dealer-schedule.sql.cjs');
const FILE='20261130012010_dealer_personal_forms.sql',SQL=fs.readFileSync(path.join(__dirname,'../supabase/migrations',FILE),'utf8');
async function createFormsFixture(){
 const f=await createSchedulerFixture(),{db,sessions}=f;
 await db.exec("create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);grant usage on schema auth to service_role;grant execute on all functions in schema auth to service_role;");
 const value=async(q,p=[])=>Object.values((await db.query(q,p)).rows[0])[0];
 async function as(role,actor,session,fn,extra={}){await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[actor||'']);await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({role,sub:actor,session_id:session,...extra})]);await db.exec('set role '+role);try{return await fn();}finally{await db.exec('reset role');}}
 const context=(actor=OWNER,company=COMPANY,opts={})=>as(opts.role||'authenticated',actor,opts.session===undefined?sessions.get(actor):opts.session,()=>value('select public.snote_dealer_forms_context($1)',[company]),opts.claims);
 const act=(action,payload={},actor=OWNER,company=COMPANY,opts={})=>as(opts.role||'service_role',null,null,()=>value('select public.snote_dealer_forms_action($1,$2,$3,$4,$5)',[actor,opts.session===undefined?sessions.get(actor):opts.session,company,action,JSON.stringify(payload)]),opts.claims);
 const snapshot=()=>value("select jsonb_object_agg(n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')',jsonb_build_object('oid',p.oid,'definition',pg_get_functiondef(p.oid),'acl',p.proacl,'owner',p.proowner)) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in('public','snote_private','snote_schedule_private','snote_operator_private') and p.proname not like 'snote_dealer_forms_%'");
 const before=await snapshot(),beforeData=await value("select jsonb_agg(to_jsonb(x) order by company_id,owner_id,dataset) from public.zc_datasets x");
 await db.exec(SQL);return {...f,value,as,context,act,before,beforeData,snapshot};
}
const profile=(patch={})=>({requestId:randomUUID(),title:'Synthetic form',filename:'synthetic.png',mimeType:'image/png',size:68,sha256:'a'.repeat(64),width:1,height:1,formatVersion:1,...patch});
async function seedObject(f,operation,patch={}){await f.db.query('insert into storage.objects(bucket_id,name,metadata) values($1,$2,$3) on conflict(bucket_id,name) do update set metadata=excluded.metadata',['snote-dealer-forms',operation.path,JSON.stringify({mimetype:'image/png',size:68,...patch})]);}
async function denied(fn,codes=['42501']){await assert.rejects(fn,e=>codes.includes(e.code));}
async function main(){
 const f=await createFormsFixture(),{db,value,as,context,act}=f;let passed=0,failed=0;const checks=[];
 const test=async(name,fn)=>{try{await fn();passed++;checks.push({name,passed:true});console.log('PASS '+name);}catch(e){failed++;checks.push({name,passed:false,code:e.code,message:e.message});console.error('FAIL '+name,{code:e.code,message:e.message,where:e.where,stack:e.stack});}};
 let upload,plan,published,removal;
 try{
 await test('additive private migration preserves all existing helpers and datasets',async()=>{
  assert.deepEqual(await f.snapshot(),f.before);assert.deepEqual(await value("select jsonb_agg(to_jsonb(x) order by company_id,owner_id,dataset) from public.zc_datasets x"),f.beforeData);
  const b=(await db.query("select public,file_size_limit,allowed_mime_types from storage.buckets where id='snote-dealer-forms'")).rows[0];assert.equal(b.public,false);assert.equal(b.file_size_limit,5242880);assert.deepEqual(b.allowed_mime_types,['image/jpeg','image/png','image/webp']);
 });
 await test('only live dealer/admin own contexts are accepted; unrelated roles and tenants are denied',async()=>{
  const beforeSessions=await value('select jsonb_agg(to_jsonb(s) order by id) from auth.sessions s');
  for(const actor of[OWNER,ADMIN]){const c=await context(actor);assert.deepEqual(c,{ok:true,companyId:COMPANY,ownerId:actor,actorId:actor,sessionId:f.sessions.get(actor)});}
  for(const actor of[ACCOUNTANT,INACTIVE,OP,OUTSIDER])await denied(()=>context(actor));
  await denied(()=>context(OWNER,FOREIGN));await denied(()=>context(OWNER,COMPANY,{role:'anon'}));await denied(()=>context(OWNER,COMPANY,{role:'service_role'}));await denied(()=>context(OWNER,COMPANY,{claims:{is_anonymous:true}}));
  assert.deepEqual((await act('list')).documents,[]);
  assert.deepEqual(await value('select jsonb_agg(to_jsonb(s) order by id) from auth.sessions s'),beforeSessions,'Forms never selects a new winning session or rewrites Auth sessions');
 });
 await test('private RLS and narrow invoker/definer ACLs prevent browser table and action access',async()=>{
  for(const table of['requests','files']){assert.equal(await value('select relrowsecurity from pg_class where oid=$1::regclass',['snote_forms_private.'+table]),true);for(const role of['anon','authenticated','service_role'])for(const permission of['SELECT','INSERT','UPDATE','DELETE','TRUNCATE'])assert.equal(await value('select has_table_privilege($1,$2,$3)',[role,'snote_forms_private.'+table,permission]),false);}
  for(const role of['anon','authenticated'])await denied(()=>act('list',{},OWNER,COMPANY,{role}));
  for(const signature of['public.snote_dealer_forms_context(uuid)','public.snote_dealer_forms_action(uuid,uuid,uuid,text,jsonb)'])assert.equal(await value('select prosecdef from pg_proc where oid=$1::regprocedure',[signature]),false);
  const privateFns=(await db.query("select prosecdef,proconfig from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='snote_forms_private' and p.proname in('context','action')")).rows;assert.equal(privateFns.length,2);assert(privateFns.every(x=>x.prosecdef&&x.proconfig.includes('search_path=""')));
  for(const role of['anon','service_role'])assert.equal(await value('select has_function_privilege($1,$2,$3)',[role,'public.snote_dealer_forms_context(uuid)','execute']),false);
  assert.equal(await value("select has_function_privilege('authenticated','public.snote_dealer_forms_action(uuid,uuid,uuid,text,jsonb)','execute')"),false);
 });
 await test('immutable upload requires real matching Storage metadata before publish and returns the public record',async()=>{
  upload=profile();plan=await act('prepare',upload);assert.equal(plan.ownerId,OWNER);assert.equal(plan.companyId,COMPANY);assert.match(plan.path,new RegExp('^'+COMPANY+'/'+OWNER+'/[a-f0-9-]+\\.png$'));assert.equal((await act('prepare',upload)).fileId,plan.fileId);
  await denied(()=>act('publish',{requestId:upload.requestId}),['40001']);await denied(()=>act('verify',{requestId:upload.requestId}),['40001']);
  await seedObject(f,plan,{mimetype:'text/html'});await denied(()=>act('verify',{requestId:upload.requestId}),['40001']);await seedObject(f,plan,{size:69});await denied(()=>act('verify',{requestId:upload.requestId}),['40001']);
  await seedObject(f,plan);assert.equal((await act('verify',{requestId:upload.requestId})).stage,'verified');published=await act('publish',{requestId:upload.requestId});assert.equal(published.document.id,plan.fileId);assert.equal(published.document.revision,1);assert.equal(published.document.title,upload.title);assert.equal(published.document.filename,upload.filename);assert.equal(published.document.size,68);assert(published.document.createdAt.endsWith('Z'));assert.equal(published.duplicate,false);assert.equal((await act('publish',{requestId:upload.requestId})).duplicate,true);assert.equal((await act('prepare',upload)).duplicate,true);assert.equal((await act('status',{requestId:upload.requestId})).duplicate,true);
 });
 await test('same-company administrators and other dealers cannot enumerate, read or delete someone else’s forms',async()=>{
  const own=await act('list'),admin=await act('list',{},ADMIN);assert.equal(own.documents.length,1);assert.deepEqual(admin.documents,[]);
  const read={id:plan.fileId,revision:1};assert.equal((await act('read',read)).path,plan.path);await denied(()=>act('read',read,ADMIN),['40001']);await denied(()=>act('read',read,OUTSIDER,FOREIGN),['40001']);await denied(()=>act('read',read,OWNER,FOREIGN));await denied(()=>act('delete',{requestId:randomUUID(),id:plan.fileId,expectedRevision:1},ADMIN),['40001']);
  assert.equal((await act('list')).documents[0].id,plan.fileId);assert(!JSON.stringify(own).includes('snote-dealer-forms'));assert(!JSON.stringify(own).includes(plan.path));
 });
 await test('request IDs bind company, owner, live session, action and exact metadata',async()=>{
  await denied(()=>act('prepare',{...upload,title:'Changed'}),['40001']);await denied(()=>act('prepare',upload,ADMIN),['40001']);
  const another=randomUUID();await db.query('insert into auth.sessions(id,user_id) values($1,$2)',[another,OWNER]);await denied(()=>act('prepare',upload,OWNER,COMPANY,{session:another}),['40001']);
  await denied(()=>act('delete',{requestId:upload.requestId,id:plan.fileId,expectedRevision:1}),['40001']);await denied(()=>act('status',{requestId:upload.requestId},ADMIN),['40001']);await denied(()=>act('status',{requestId:randomUUID()}),['40001']);
 });
 await test('strict title, filename, size, format, dimensions and action payload validation reject malformed reservations',async()=>{
  const bad=[{title:''},{title:'x'.repeat(121)},{title:' leading'},{title:'trailing '},{title:'line\nnext'},{filename:''},{filename:'../x.png'},{filename:'x\\y.png'},{filename:'x'.repeat(181)},{mimeType:'image/svg+xml'},{mimeType:null},{size:0},{size:5242881},{size:1.5},{width:16385},{height:0},{width:10000,height:10000},{sha256:'A'.repeat(64)},{formatVersion:2},{ownerId:ADMIN}];
  for(const patch of bad)await denied(()=>act('prepare',profile(patch)),['22023']);
  for(const [action,payload]of[['list',{extra:true}],['read',{id:plan.fileId,revision:2}],['read',{id:plan.fileId,revision:'1'}],['delete',{requestId:randomUUID(),id:plan.fileId,expectedRevision:2}],['cleanup_finish',{fileId:plan.fileId,token:randomUUID(),success:'true'}],['unknown',{}]])await denied(()=>act(action,payload),['22023']);
 });
 await test('delete is idempotent, preserves revision two and prevents stale reads or upload replays',async()=>{
  removal={requestId:randomUUID(),id:plan.fileId,expectedRevision:1};const deleted=await act('delete',removal);assert.deepEqual(deleted,{ok:true,companyId:COMPANY,ownerId:OWNER,id:plan.fileId,revision:2,deleted:true,duplicate:false});assert.equal((await act('delete',removal)).duplicate,true);assert.equal((await act('status',{requestId:removal.requestId})).duplicate,true);assert.deepEqual((await act('list')).documents,[]);
  await denied(()=>act('read',{id:plan.fileId,revision:1}),['40001']);await denied(()=>act('prepare',upload),['40001']);await denied(()=>act('publish',{requestId:upload.requestId}),['40001']);await denied(()=>act('delete',{...removal,requestId:randomUUID()}),['40001']);
 });
 await test('cleanup leases remain scoped, exclude live files and do not edit Storage metadata',async()=>{
  const p=profile({title:'Keep active'}),o=await act('prepare',p);await seedObject(f,o);await act('verify',{requestId:p.requestId});await act('publish',{requestId:p.requestId});
  const objects=await value("select count(*)::int from storage.objects where bucket_id='snote-dealer-forms'"),pending=await act('cleanup_claim');assert(pending.files.some(x=>x.fileId===plan.fileId));assert(!pending.files.some(x=>x.fileId===o.fileId));assert.deepEqual((await act('cleanup_claim',{},ADMIN)).files,[]);assert.equal(await value("select count(*)::int from storage.objects where bucket_id='snote-dealer-forms'"),objects);
  const claimed=pending.files.find(x=>x.fileId===plan.fileId);await act('cleanup_finish',{fileId:claimed.fileId,token:claimed.token,success:false});assert.equal(await value('select stage from snote_forms_private.files where id=$1',[claimed.fileId]),'orphan');await db.query("update snote_forms_private.files set expires_at=clock_timestamp()-interval'1 second' where id=$1",[claimed.fileId]);const retry=(await act('cleanup_claim')).files.find(x=>x.fileId===claimed.fileId);assert(retry);assert.notEqual(retry.token,claimed.token);await act('cleanup_finish',{fileId:claimed.fileId,token:claimed.token,success:true});assert.equal(await value('select stage from snote_forms_private.files where id=$1',[claimed.fileId]),'deleting');await act('cleanup_finish',{fileId:retry.fileId,token:retry.token,success:true});assert.equal(await value('select stage from snote_forms_private.files where id=$1',[claimed.fileId]),'deleted');assert.equal((await act('status',{requestId:removal.requestId})).duplicate,true);
 });
 await test('expired or discarded reservations cannot publish or return to the active list',async()=>{
  for(const reason of['expired','discard']){const p=profile({title:reason}),o=await act('prepare',p);await seedObject(f,o);await act('verify',{requestId:p.requestId});if(reason==='expired')await db.query("update snote_forms_private.files set expires_at=clock_timestamp()-interval'1 second' where id=$1",[o.fileId]);else await act('discard',{requestId:p.requestId});await denied(()=>act('publish',{requestId:p.requestId}),['40001']);const jobs=await act('cleanup_claim');assert(jobs.files.some(x=>x.fileId===o.fileId));await denied(()=>act('verify',{requestId:p.requestId}),['40001']);}
 });
 await test('live session revocation, expired Auth, role and membership changes also stop service actions',async()=>{
  for(const actor of[ACCOUNTANT,INACTIVE,OP])await denied(()=>act('list',{},actor));
  await denied(()=>act('list',{},OWNER,COMPANY,{session:randomUUID()}));await denied(()=>context(OWNER,COMPANY,{session:f.sessions.get(ADMIN)}));
  const sid=f.sessions.get(OWNER);await db.query("update auth.sessions set not_after=clock_timestamp()-interval'1 minute' where id=$1",[sid]);await denied(()=>act('list'));await db.query('update auth.sessions set not_after=null where id=$1',[sid]);
  await db.query('update public.zc_members set active=false where user_id=$1',[OWNER]);await denied(()=>act('list'));await db.query('update public.zc_members set active=true where user_id=$1',[OWNER]);
  await db.query("update auth.users set banned_until=clock_timestamp()+interval'1 day' where id=$1",[OWNER]);await denied(()=>act('list'));await db.query('update auth.users set banned_until=null where id=$1',[OWNER]);
  await db.query('insert into snote_operator_private.company_state(company_id,archived) values($1,true)',[COMPANY]);await denied(()=>act('list'));await db.query('delete from snote_operator_private.company_state where company_id=$1',[COMPANY]);assert.equal((await act('list')).ownerId,OWNER);
 });
 await test('one hundred active or unexpired reservations is an owner-only capacity boundary with safe retries',async()=>{
  const reservations=[];for(let i=0;i<100;i++){const p=profile({title:'Capacity '+i});reservations.push({profile:p,plan:await act('prepare',p,ADMIN)});}assert.equal((await act('prepare',reservations[0].profile,ADMIN)).fileId,reservations[0].plan.fileId);await denied(()=>act('prepare',profile(),ADMIN),['54000']);
  await act('discard',{requestId:reservations[0].profile.requestId},ADMIN);const replacement=await act('prepare',profile({title:'Freed reservation'}),ADMIN);assert(replacement.fileId);await denied(()=>act('prepare',profile(),ADMIN),['54000']);
  await db.query("update snote_forms_private.files set expires_at=clock_timestamp()-interval'1 second' where id=$1",[reservations[1].plan.fileId]);assert((await act('prepare',profile({title:'Expired reservation released'}),ADMIN)).fileId);assert((await act('prepare',profile({title:'Other owner remains independent'}))).fileId);
 });
 await test('restrictive Storage guard blocks broad browser policies without changing other buckets',async()=>{
  await db.exec('create policy forms_test_broad_read on storage.objects for select to authenticated using(true);create policy forms_test_broad_insert on storage.objects for insert to authenticated with check(true)');
  assert.equal(await as('authenticated',OWNER,f.sessions.get(OWNER),()=>value("select count(*)::int from storage.objects where bucket_id='snote-dealer-forms'")),0);await denied(()=>as('authenticated',OWNER,f.sessions.get(OWNER),()=>db.query("insert into storage.objects(bucket_id,name) values('snote-dealer-forms','forged')")));await as('authenticated',OWNER,f.sessions.get(OWNER),()=>db.query("insert into storage.objects(bucket_id,name) values('synthetic-other-bucket','still-allowed')"));await db.exec('drop policy forms_test_broad_read on storage.objects;drop policy forms_test_broad_insert on storage.objects');
 });
 await test('reapplying migration preserves private rows, published results and existing code and data',async()=>{
  const data=()=>value("select jsonb_build_object('files',(select jsonb_agg(to_jsonb(x) order by id) from snote_forms_private.files x),'requests',(select jsonb_agg(to_jsonb(x) order by id) from snote_forms_private.requests x))"),before=await data();await db.exec(SQL);assert.deepEqual(await data(),before);assert.deepEqual(await f.snapshot(),f.before);assert.deepEqual(await value("select jsonb_agg(to_jsonb(x) order by company_id,owner_id,dataset) from public.zc_datasets x"),f.beforeData);
 });
 const result={ok:failed===0,passed,failed,checks,migration:FILE,sha256:createHash('sha256').update(SQL).digest('hex'),hostedReads:0,hostedWrites:0};const out=process.env.SNOTE_FORMS_SQL_RESULT||'/workspace/work/dealer-forms-v2274/sql/results.json';fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({passed,failed,sha256:result.sha256}));if(failed)process.exitCode=1;
 }finally{await db.close();}
}
if(require.main===module)main().catch(e=>{console.error({code:e.code,message:e.message,where:e.where,stack:e.stack});process.exitCode=1;});
module.exports={createFormsFixture,FILE,SQL,COMPANY,FOREIGN,OWNER,ADMIN,ACCOUNTANT,OUTSIDER,INACTIVE,OP,profile,seedObject};
