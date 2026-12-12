'use strict';
// Actual local PostgreSQL RPCs, ACL and RLS; all contacts/evidence are synthetic.
// NODE_PATH=/workspace/work/deps/node_modules node tests/purchase-document-dealer-phone.sql.cjs
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {createPermissionFixture,COMPANY,FOREIGN,OWNER,RECIPIENT,UPLOADER,ADMIN}=require('./vehicle-share-permissions-db.cjs');
const {ACCOUNTANT,INACTIVE}=require('./recycle-bin-db.cjs');
const ROOT=path.resolve(__dirname,'..'),FILE='20261209153658_purchase_document_dealer_phone.sql';
const SQL=()=>fs.readFileSync(path.join(ROOT,'supabase/migrations',FILE),'utf8'),ROLLBACK=()=>fs.readFileSync(path.join(ROOT,'supabase/rollbacks',FILE),'utf8');
const PROFILE_PHONE='01022223333',CHANGED_PHONE='01033334444',STALE_PHONE='01011112222',COMPANY_PHONE='01077778888';
const SIG={version:1,strokes:[[[.1,.2],[.4,.7],[.8,.4]]]},CIPHER='spc2.'+'a'.repeat(24)+'.'+'bc'.repeat(100),H=x=>crypto.createHash('sha256').update(String(x)).digest('hex'),UUID=()=>crypto.randomUUID();
const OUT=process.env.PURCHASE_DEALER_PHONE_SQL_OUT||'/workspace/work/purchase-details-v2336/sql';
async function bootstrap({applyMigration=true}={}){
 const f=await createPermissionFixture();await f.db.exec('reset role');
 await f.db.exec("alter table public.zc_companies add column if not exists phone text default '',add column if not exists business_phone text default '',add column if not exists business_address text default '',add column if not exists business_address_detail text default ''");
 for(const file of ['20261106113504_personal_profile_editor.sql','20261106131154_verified_profile_contact.sql','20261209081719_purchase_confirmation.sql','20261209131401_purchase_customer_documents_v2.sql'])await f.db.exec(fs.readFileSync(path.join(ROOT,'supabase/migrations',file),'utf8'));
 if(applyMigration)await f.db.exec(SQL());return f;
}
async function run(){
 const f=await bootstrap({applyMigration:false}),{db,actor}=f,checks=[];let serial=0;
 const raw=async(q,a=[])=>{await db.exec('reset role');return db.query(q,a);},exec=async(q)=>{await db.exec('reset role');return db.exec(q);};
 const rpc=async(role,who,name,args={})=>{await actor(who,role);const entries=Object.entries(args);return(await db.query('select public.snote_purchase_'+name+'('+entries.map(([k],i)=>'"'+k+'"=>$'+(i+1)).join(',')+') value',entries.map(([,v])=>v!==null&&typeof v==='object'?JSON.stringify(v):v))).rows[0].value;};
 const staff=(name,args,who=OWNER)=>rpc('authenticated',who,name,args),service=(name,args)=>rpc('service_role',null,name,args);
 const request=async(r)=>(await raw('select * from snote_purchase_private.requests where id=$1',[r.id])).rows[0];
 const stored=async()=>{const out={};for(const table of ['snote_purchase_private.requests','snote_purchase_private.records','snote_purchase_private.otp_sends','snote_private.member_profiles','public.zc_members','public.zc_companies','public.zc_datasets','public.zc_customers','public.zc_media','public.zc_audit'])out[table]=(await raw('select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text),\'[]\') value from '+table+' t')).rows[0].value;return out;};
 const catalog=async()=>(await raw("select n.nspname schema,p.proname name,pg_get_function_identity_arguments(p.oid) args,md5(p.prosrc) body,p.prosecdef,p.proconfig,p.proacl::text acl,pg_get_userbyid(p.proowner) owner from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in('public','snote_private','snote_purchase_private','snote_intake_private') order by n.nspname,p.proname,args")).rows;
 const deny=async(fn)=>{try{const v=await fn();assert.equal(v.ok,false,JSON.stringify(v));assert(['FORBIDDEN','INVALID_LINK'].includes(v.code),JSON.stringify(v));}catch(e){if(e.code!=='42501')throw e;}};
 const age=()=>raw("update snote_purchase_private.requests set created_at=created_at-interval '2 hours',expires_at=expires_at-interval '2 hours' where created_at>clock_timestamp()-interval '1 hour'");
 const check=async(name,fn)=>{await fn();checks.push(name);console.log('PASS '+name);await age();};
 const fresh=async({v2=true,key=UUID(),hash=H('token'+(++serial)),who=OWNER}={})=>{const snapshot={customerName:'합성 매입고객',plate:'12가3456',amountWon:12345678,phone:'010'+String(10000000+(++serial))};const result=await staff(v2?'create_v2':'create',{p_request_id:key,p_token_hash:hash,p_snapshot:snapshot},who);assert.equal(result.ok,true,JSON.stringify(result));return{...result,snapshot,key,hash,who};};
 const verify=async(r)=>{const challenge=UUID(),otp=H('otp'+(++serial)),session=H('session'+(++serial));assert.equal((await service('challenge',{p_token_hash:r.hash,p_phone:r.snapshot.phone,p_challenge_id:challenge,p_otp_hash:otp})).ok,true);assert.equal((await service('delivery',{p_id:r.id,p_kind:'otp',p_challenge_id:challenge,p_status:'sent'})).ok,true);const verification=await service('verify',{p_token_hash:r.hash,p_challenge_id:challenge,p_otp_hash:otp,p_session_hash:session});assert.equal(verification.ok,true);return{...r,session,verification};};
 const submit=(r,{v2=true,submission=r.submission||UUID(),cipher=CIPHER}={})=>service(v2?'submit_v2':'submit',{p_token_hash:r.hash,p_session_hash:r.session,p_submission_id:submission,p_signature:SIG,p_consent_version:v2?'purchase-v2':'purchase-v1',...(v2?{p_customer_cipher:cipher,p_customer_hash:H('customer-profile-exact')}: {})});
 const setPhone=phone=>raw('update snote_private.member_profiles set phone=$1,revision=revision+1 where user_id=$2',[phone,OWNER]);
 let oldV1,legacy,legacyPending,pinned,done,beforeCatalog;
 try{
  await raw('update public.zc_members set phone=$1 where user_id=$2',[STALE_PHONE,OWNER]);await raw('update public.zc_companies set phone=$1,business_phone=$1 where id=$2',[COMPANY_PHONE,COMPANY]);
  await raw('insert into snote_private.member_profiles(user_id,phone) values($1,$2),($3,$4)',[OWNER,PROFILE_PHONE,UPLOADER,'01055556666']);
  oldV1=await verify(await fresh({v2:false}));oldV1.submission=UUID();oldV1.done=await submit(oldV1,{v2:false});assert.equal(oldV1.done.ok,true);
  legacyPending=await fresh();legacy=await verify(await fresh());legacy.submission=UUID();legacy.done=await submit(legacy);assert.equal(legacy.done.ok,true);assert(!Object.hasOwn((await request(legacy)).document_context,'dealer'));
  const before=await stored();beforeCatalog=await catalog();await exec(SQL());
  await check('migration changes exactly two private bodies and leaves every row, wrapper, ACL, RLS and owner untouched',async()=>{
   assert.deepEqual(await stored(),before);const after=await catalog();assert.equal(after.length,beforeCatalog.length);const changed=[];for(let n=0;n<after.length;n++){const a={...after[n]},b={...beforeCatalog[n]};if(a.body!==b.body)changed.push(a.schema+'.'+a.name);delete a.body;delete b.body;assert.deepEqual(a,b);}assert.deepEqual(changed,['snote_purchase_private.snote_purchase_create_v2','snote_purchase_private.snote_purchase_read_v2']);
   assert((await raw("select rowsecurity from pg_tables where schemaname='snote_purchase_private'")).rows.every(r=>r.rowsecurity));
  });
  await check('new request pins authoritative private dealer phone, distinct from company, stale metadata and customer phone',async()=>{
   pinned=await fresh();const row=await request(pinned);assert.deepEqual(row.document_context.dealer,{phone:PROFILE_PHONE});assert.notEqual(row.phone,PROFILE_PHONE);assert.equal(row.document_context.company.business_phone,COMPANY_PHONE);const read=await staff('read_v2',{p_id:pinned.id});assert.deepEqual(read.record.documentContext.dealer,{phone:PROFILE_PHONE});assert.deepEqual(Object.keys(read.record.documentContext).sort(),['company','dealer','vehicle']);
  });
  await check('phone/profile changes do not rewrite create retries, completion snapshots or exact signed retries',async()=>{
   await setPhone(CHANGED_PHONE);const before=await stored(),repeat=await staff('create_v2',{p_request_id:pinned.key,p_token_hash:H('unused-retry-token'),p_snapshot:pinned.snapshot});assert.equal(repeat.created,false);assert.deepEqual(await stored(),before);pinned=await verify(pinned);pinned.submission=UUID();done=await submit(pinned);assert.equal(done.ok,true);assert.deepEqual((await staff('read_v2',{p_id:done.recordId})).record.documentContext.dealer,{phone:PROFILE_PHONE});const evidence=await stored(),retry=await submit(pinned,{cipher:'spc2.'+'b'.repeat(24)+'.'+'ad'.repeat(110)});assert.equal(retry.alreadySubmitted,true);assert.deepEqual(await stored(),evidence);
  });
  await check('legacy object contexts gain current scoped phone in read responses only, retaining company/vehicle and exact evidence',async()=>{
   const before=await stored(),oldContext=(await request(legacy)).document_context;for(const r of [legacy,legacyPending]){const ids=r.done?[r.id,r.done.recordId]:[r.id];for(const id of ids){const read=await staff('read_v2',{p_id:id});assert.equal(read.ok,true);assert.deepEqual(read.record.documentContext.dealer,{phone:CHANGED_PHONE});const context={...read.record.documentContext};delete context.dealer;assert.deepEqual(context,(await request(r)).document_context);}}assert.deepEqual((await request(legacy)).document_context,oldContext);assert.deepEqual(await stored(),before);
  });
  await check('old v1 null contexts remain null and never become incomplete dealer-only document objects',async()=>{
   const before=await stored(),read=await staff('read_v2',{p_id:oldV1.done.recordId});assert.equal(read.record.documentContext,null);assert.equal(read.record.consentVersion,'purchase-v1');assert(!Object.hasOwn(read.record,'customerCipher'));assert.deepEqual(await stored(),before);
  });
  await check('authoritative blank stays blank after profile changes and never resurrects stale member/company/customer phones',async()=>{
   // Simulate a historical authoritative blank without changing production constraints.
   await exec('alter table snote_private.member_profiles drop constraint member_profiles_phone_check');let blank;
   try{await setPhone('');blank=await fresh();assert.deepEqual((await request(blank)).document_context.dealer,{phone:''});const legacyRead=await staff('read_v2',{p_id:legacy.done.recordId});assert.deepEqual(legacyRead.record.documentContext.dealer,{phone:''});await setPhone(CHANGED_PHONE);assert.deepEqual((await staff('read_v2',{p_id:blank.id})).record.documentContext.dealer,{phone:''});}
   finally{await setPhone(CHANGED_PHONE);await exec("alter table snote_private.member_profiles add constraint member_profiles_phone_check check(phone ~ '^(010[0-9]{8}|01[16789][0-9]{7,8})$')");}
  });
  await check('missing profile uses only the existing authorized snapshot policy and never another dealer or company contact',async()=>{
   const profile=(await raw('select * from snote_private.member_profiles where user_id=$1',[OWNER])).rows[0];await raw('delete from snote_private.member_profiles where user_id=$1',[OWNER]);
   try{const metadata=await fresh();assert.equal((await request(metadata)).document_context.dealer.phone,STALE_PHONE);await raw('update public.zc_members set phone=$1 where user_id=$2',['',OWNER]);const empty=await fresh();assert.equal((await request(empty)).document_context.dealer.phone,'');assert.equal((await staff('read_v2',{p_id:legacy.done.recordId})).record.documentContext.dealer.phone,'');}
   finally{await raw('insert into snote_private.member_profiles(user_id,phone,address,revision,updated_at) values($1,$2,$3,$4,$5)',[OWNER,profile.phone,profile.address,profile.revision,profile.updated_at]);await raw('update public.zc_members set phone=$1 where user_id=$2',[STALE_PHONE,OWNER]);}
  });
  await check('public info, OTP verify/context and staff lists never expose dealer context or contact',async()=>{
   const r=await verify(await fresh()),values=[r.verification,await service('info',{p_token_hash:r.hash}),await service('context',{p_token_hash:r.hash,p_session_hash:r.session}),await staff('list',{p_status:'all',p_cursor:null,p_limit:30})];for(const v of values){assert(!JSON.stringify(v).includes(CHANGED_PHONE));assert(!JSON.stringify(v).includes('documentContext'));assert(!JSON.stringify(v).includes('dealer'));}assert.equal(r.verification.snapshot.phone,r.snapshot.phone);
  });
  await check('other dealers, other companies, admin, accountant, inactive, anonymous and service-role reads remain denied',async()=>{
   for(const who of [UPLOADER,RECIPIENT,ADMIN,ACCOUNTANT,INACTIVE])for(const id of [pinned.id,legacy.done.recordId])await deny(()=>staff('read_v2',{p_id:id},who));for(const role of ['anon','service_role'])await deny(()=>rpc(role,null,'read_v2',{p_id:done.recordId}));await actor(OWNER,'authenticated',true);await assert.rejects(()=>db.query('select public.snote_purchase_read_v2($1)',[done.recordId]),e=>e.code==='42501');
  });
  await check('active membership, tenant binding and ban checks run before any legacy contact fallback',async()=>{
   for(const [change,restore]of [[()=>raw('update public.zc_members set active=false where user_id=$1',[OWNER]),()=>raw('update public.zc_members set active=true where user_id=$1',[OWNER])],[()=>raw('update public.zc_members set company_id=$1 where user_id=$2',[FOREIGN,OWNER]),()=>raw('update public.zc_members set company_id=$1 where user_id=$2',[COMPANY,OWNER])],[()=>raw("update auth.users set banned_until=clock_timestamp()+interval '1 day' where id=$1",[OWNER]),()=>raw('update auth.users set banned_until=null where id=$1',[OWNER])]]){await change();const before=await stored();try{await deny(()=>staff('read_v2',{p_id:legacy.done.recordId}));assert.deepEqual(await stored(),before);}finally{await restore();}}
  });
  await check('private profile helper/table and purchase rows remain unavailable outside existing RPC roles',async()=>{
   for(const role of ['anon','authenticated','service_role']){assert.equal((await raw("select has_function_privilege($1,'snote_private.profile_actor_snapshot(uuid,uuid)','EXECUTE') value",[role])).rows[0].value,false);for(const table of ['snote_private.member_profiles','snote_purchase_private.requests','snote_purchase_private.records'])assert.equal((await raw("select has_table_privilege($1,$2,'SELECT,INSERT,UPDATE,DELETE') value",[role,table])).rows[0].value,false);}for(const schema of ['public','snote_purchase_private'])for(const name of ['snote_purchase_create_v2(uuid,text,jsonb)','snote_purchase_read_v2(uuid)'])for(const role of ['anon','authenticated','service_role'])assert.equal((await raw("select has_function_privilege($1,$2,'EXECUTE') value",[role,schema+'.'+name])).rows[0].value,role==='authenticated');
  });
  await check('reapply and rollback preserve all evidence and snapshots while restoring exact previous private functions',async()=>{
   const before=await stored();await exec(SQL());assert.deepEqual(await stored(),before);await exec(ROLLBACK());assert.deepEqual(await stored(),before);assert.deepEqual(await catalog(),beforeCatalog);assert.equal((await staff('read_v2',{p_id:done.recordId})).record.documentContext.dealer.phone,PROFILE_PHONE);assert(!Object.hasOwn((await staff('read_v2',{p_id:legacy.done.recordId})).record.documentContext,'dealer'));await exec(SQL());assert.deepEqual(await stored(),before);
  });
  await check('unexpected concurrent function edits abort both migration and rollback without partial replacement',async()=>{
   for(const signature of ['snote_purchase_private.snote_purchase_create_v2(uuid,text,jsonb)','snote_purchase_private.snote_purchase_read_v2(uuid)']){const definition=(await raw('select pg_get_functiondef($1::regprocedure) value',[signature])).rows[0].value;await exec(definition.replace('BEGIN','BEGIN\n -- synthetic concurrent body change').replace('begin','begin\n -- synthetic concurrent body change'));try{for(const sql of [SQL(),ROLLBACK()]){let error;try{await exec(sql);}catch(e){error=e;await db.exec('rollback');}assert.equal(error?.code,'55000');assert.match(error.message,/PURCHASE_DOCUMENT_FUNCTION_CHANGED/);}}finally{await db.exec('rollback');await exec(definition);}}
  });
  const endpoints=(await raw("select n.nspname schema,p.proname,p.oid::regprocedure::text regprocedure,pg_get_function_identity_arguments(p.oid) arguments,md5(p.prosrc) \"bodyMd5\",length(p.prosrc) \"bodyLength\",p.prosecdef,p.proconfig,p.proacl::text acl,pg_get_userbyid(p.proowner) owner,has_function_privilege('anon',p.oid,'EXECUTE') \"anonExecute\",has_function_privilege('authenticated',p.oid,'EXECUTE') \"authenticatedExecute\",has_function_privilege('service_role',p.oid,'EXECUTE') \"serviceRoleExecute\" from pg_proc p join pg_namespace n on n.oid=p.pronamespace where (n.nspname='snote_purchase_private' and p.proname in('snote_purchase_create_v2','snote_purchase_read_v2')) or(n.nspname='public' and p.proname in('snote_purchase_create_v2','snote_purchase_read_v2')) order by n.nspname,p.proname")).rows;
  const result={passed:true,groups:checks.length,checks,syntheticOnly:true,productionReads:0,productionWrites:0,providerCalls:0,migration:FILE,migrationSHA256:H(SQL()),rollbackSHA256:H(ROLLBACK()),testSHA256:H(fs.readFileSync(__filename)),limitations:['PGlite is one backend: row locks and idempotent semantics run, but real multi-session concurrent locks are not simulated.','Historical records have no recoverable historic dealer phone; legacy read fallback is the current authorized profile response only.']};fs.mkdirSync(OUT,{recursive:true});fs.writeFileSync(path.join(OUT,'results.json'),JSON.stringify(result,null,2)+'\n');fs.writeFileSync(path.join(OUT,'endpoint-metadata.json'),JSON.stringify({migration:FILE,source:'Actual PGlite pg_proc catalog',endpoints},null,2)+'\n');console.log(JSON.stringify(result));
 }finally{await db.close();}
}
if(require.main===module)run().catch(e=>{console.error(e.stack||e);process.exitCode=1;});
module.exports={bootstrap,FILE,SQL,ROLLBACK,PROFILE_PHONE,CHANGED_PHONE,STALE_PHONE,COMPANY_PHONE};
