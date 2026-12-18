'use strict';
// Actual PostgreSQL migrations, locks, constraints and ACLs over synthetic rows.
// No operating database, network, customer document or SMS service is used.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {harness}=require('./customer-intake-after-trash.sql.cjs');
const {OWNER,RECIPIENT,COMPANY}=require('./vehicle-share-permissions-db.cjs');
const ROOT=path.resolve(__dirname,'..'),FILE='20261218024221_sales_intake_conditional_documents.sql';
const SQL=()=>fs.readFileSync(path.join(ROOT,'supabase/migrations',FILE),'utf8');
const CAR='synthetic-conditional-document-car',CIPHER='smi1.'+'1'.repeat(24)+'.'+'a'.repeat(58);
const SIGNATURE={version:1,strokes:[[[.1,.2],[.7,.8]]]},DOCUMENT=Buffer.alloc(156,7).toString('base64');
const CUSTOMER={name:'합성 선택 고객',phone:'01012345678',addressBase:'합성시 시험로 1',addressDetail:'101호',mailingBase:'',mailingDetail:'',sameAddress:true,refundBank:'',refundAccount:'',refundHolder:'',refundConsent:false};
const RECEIPT={children:'two',business:'invoice',privacyConsent:true,insuranceConfirmed:true,delegationConfirmed:true,cashConfirmed:false,consentVersion:'receipt-v1'};
const SIG='public.snote_intake_submit_v6(text,text,jsonb,text,text,jsonb,jsonb,jsonb,uuid,boolean)';
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
let passed=0;
async function run(){
 const h=await harness(),{db}=h;
 const apply=async()=>{await h.raw('select 1');await db.exec(SQL());};
 const verified=()=>h.create(CAR).then(link=>h.verify(link));
 const args=(link,joint=false,documents={},receipt=RECEIPT)=>({p_token_hash:link.hash,p_session_hash:link.session,p_customer:CUSTOMER,p_consent_version:'2026-11-01',p_identity_cipher:CIPHER,p_signature:SIGNATURE,p_receipt_details:receipt,p_documents:documents,p_request_id:link.id,p_joint_ownership:joint});
 const submit=(link,joint=false,documents={},receipt=RECEIPT)=>h.service('snote_intake_submit_v6',args(link,joint,documents,receipt));
 const docs=link=>h.raw('select slot,encode(ciphertext,\'hex\') as ciphertext,accepted_at,notice_version from snote_intake_private.id_images where intake_id=$1 order by slot',[link.id]);
 const read=(link,slot='list',actor=OWNER)=>h.rpc(actor,'snote_intake_read_id_image',{p_id:link.id,p_slot:slot});
 const reset=async()=>{await h.raw('truncate public.snote_customer_intake cascade');await h.raw('truncate public.snote_customer_intake_otp_sends');await h.raw('truncate public.zc_customers cascade');await h.raw('update public.zc_members set active=true');};
 const check=async(name,fn,clean=true)=>{if(clean)await reset();await fn();passed++;console.log('PASS '+name);};
 try{
  await h.apply();
  for(const file of ['20261216103027_sales_intake_id_images.sql','20261216115133_sales_intake_business_document.sql'])await db.exec(fs.readFileSync(path.join(ROOT,'supabase/migrations',file),'utf8'));
  await h.addCar(CAR);
  const legacy=await verified(),legacyArgs=args(legacy,true,{joint:DOCUMENT});delete legacyArgs.p_joint_ownership;
  assert.equal((await h.service('snote_intake_submit_v5',legacyArgs)).ok,true);
  const legacyRow=await h.request(legacy),legacyCustomer=await h.saved(CAR),legacyDocs=await docs(legacy);
  const v5Before=await h.value("select pg_get_functiondef('public.snote_intake_submit_v5(text,text,jsonb,text,text,jsonb,jsonb,jsonb,uuid)'::regprocedure) as value");
  await apply();
  await check('upgrade and repeat preserve legacy signatures, choices, ciphertext, v5 behavior and ACLs',async()=>{
   await apply();assert.deepEqual(await h.request(legacy),legacyRow);assert.deepEqual(await h.saved(CAR),legacyCustomer);assert.deepEqual(await docs(legacy),legacyDocs);
   assert.equal(await h.value("select pg_get_functiondef('public.snote_intake_submit_v5(text,text,jsonb,text,text,jsonb,jsonb,jsonb,uuid)'::regprocedure) as value"),v5Before);
   assert.deepEqual((await read(legacy)).slots,['joint']);assert.equal((await read(legacy,'joint')).ok,true);
   assert.equal((await submit(legacy,true,{joint:DOCUMENT})).code,'ALREADY_SUBMITTED');assert.equal(Object.hasOwn((await h.request(legacy)).submission_payload,'jointOwnership'),false);
   assert.equal(await h.value("select relrowsecurity as value from pg_class where oid='snote_intake_private.id_images'::regclass"),true);
   for(const role of ['anon','authenticated','service_role']){
    assert.equal(await h.value('select has_function_privilege($1,$2,$3) as value',[role,SIG,'EXECUTE']),role==='service_role');
    assert.equal(await h.value('select has_function_privilege($1,$2,$3) as value',[role,'public.snote_intake_read_id_image(uuid,text)','EXECUTE']),role==='authenticated');
    await h.actor(null,role);try{await assert.rejects(()=>db.query('select * from snote_intake_private.id_images'),e=>e.code==='42501');}finally{await h.raw('select 1');}
   }
  },false);
  await check('unchecked ownership persists as false without documents in the signed and new canonical customer',async()=>{
   const link=await verified(),result=await submit(link);assert.equal(result.ok,true);assert.equal(result.canonicalApplied,true);
   const row=await h.request(link),customer=await h.saved(CAR);assert.equal(row.submission_payload.jointOwnership,false);assert.equal(customer.payload.jointOwnership,false);
   assert.deepEqual(row.submission_payload.receiptDetails,RECEIPT);assert.deepEqual(customer.payload.customerSignature,SIGNATURE);assert.equal(customer.payload.intakeSource.requestId,link.id);
   assert.deepEqual(await docs(link),[]);assert.equal((await h.list(CAR))[0].submission.jointOwnership,false);
  });
  await check('all four documents remain private with one family slot and the correct per-slot notice',async()=>{
   const link=await verified();assert.equal((await submit(link,true,{owner:DOCUMENT,joint:DOCUMENT,business:DOCUMENT,family:DOCUMENT})).ok,true);
   assert.equal((await h.request(link)).submission_payload.jointOwnership,true);assert.equal((await h.saved(CAR)).payload.jointOwnership,true);
   assert.deepEqual((await read(link)).slots,['owner','joint','business','family']);
   assert.deepEqual(Object.fromEntries((await docs(link)).map(row=>[row.slot,row.notice_version])),{business:'sales-docs-v2',family:'sales-docs-v3',joint:'id-photo-v1',owner:'id-photo-v1'});
   assert.equal((await read(link,'family')).ciphertext,DOCUMENT);
   const listed=JSON.stringify(await h.list(CAR));assert.equal(listed.includes(DOCUMENT),false);assert.equal(listed.includes('ciphertext'),false);
  });
  await check('both multi-child selections accept a single either-document family slot',async()=>{
   for(const children of ['two','three']){
    const link=await verified();assert.equal((await submit(link,false,{family:DOCUMENT},{...RECEIPT,children})).ok,true);
    assert.deepEqual((await read(link)).slots,['family']);assert.equal((await docs(link)).length,1);
   }
  });
  await check('SQL rejects ineligible, unconsented, missing, unknown and malformed modern inputs before writes',async()=>{
   const link=await verified(),base=args(link);
   const invalid=[{p_joint_ownership:null},{p_documents:null},{p_documents:[]},{p_documents:{joint:DOCUMENT}},
    ...[null,'none','four'].map(children=>({p_documents:{family:DOCUMENT},p_receipt_details:{...RECEIPT,children}})),
    {p_documents:{family:DOCUMENT},p_receipt_details:{...RECEIPT,privacyConsent:false}},
    {p_documents:{owner:DOCUMENT},p_receipt_details:{...RECEIPT,privacyConsent:false}},
    {p_documents:{business:DOCUMENT},p_receipt_details:{...RECEIPT,business:'cash',cashConfirmed:true}},
    {p_documents:{business:DOCUMENT},p_receipt_details:{...RECEIPT,cashConfirmed:true}},
    {p_documents:{family:null}},{p_documents:{family:1}},{p_documents:{family:'tiny'}},
    {p_documents:{family:'a'.repeat(737337)}},{p_documents:{family_register:DOCUMENT}},
    {p_documents:{family:DOCUMENT},p_receipt_details:null},{p_request_id:null}];
   for(const change of invalid)assert.equal((await h.service('snote_intake_submit_v6',{...base,...change})).code,'VALIDATION_ERROR',JSON.stringify(change).slice(0,150));
   assert.equal((await h.request(link)).submitted_at,null);assert.equal(await h.saved(CAR),undefined);assert.deepEqual(await docs(link),[]);
  });
  await check('request binding, valid phone session and active owner remain required without documents',async()=>{
   const link=await verified();
   assert.equal((await h.service('snote_intake_submit_v6',{...args(link),p_request_id:crypto.randomUUID()})).code,'VALIDATION_ERROR');
   assert.equal((await h.service('snote_intake_submit_v6',{...args(link),p_session_hash:hash('wrong')})).code,'SESSION_EXPIRED');
   await h.raw("update public.snote_customer_intake set session_expires_at=clock_timestamp()-interval '1 second' where id=$1",[link.id]);
   assert.equal((await submit(link)).code,'SESSION_EXPIRED');
   await h.raw("update public.snote_customer_intake set session_expires_at=clock_timestamp()+interval '10 minutes' where id=$1",[link.id]);
   await h.raw('update public.zc_members set active=false where user_id=$1',[OWNER]);assert.equal((await submit(link)).ok,false);
   assert.equal((await h.request(link)).submitted_at,null);assert.equal(await h.saved(CAR),undefined);
  });
  await check('identical retries stay read-only while changed ownership cannot amend a signed request',async()=>{
   const link=await verified();assert.equal((await submit(link,false)).ok,true);const row=await h.request(link),customer=await h.saved(CAR);
   assert.equal((await submit(link,false,{family:DOCUMENT})).alreadySubmitted,true);assert.deepEqual(await docs(link),[]);
   assert.equal((await submit(link,true)).code,'ALREADY_SUBMITTED');assert.deepEqual(await h.request(link),row);assert.deepEqual(await h.saved(CAR),customer);
  });
  await check('an existing canonical customer is unchanged by a later independently signed ownership choice',async()=>{
   const first=await verified();assert.equal((await submit(first,true)).canonicalApplied,true);const canonical=await h.saved(CAR);
   const second=await verified(),result=await submit(second,false,{family:DOCUMENT});assert.equal(result.ok,true);assert.equal(result.canonicalApplied,false);
   assert.equal((await h.request(second)).submission_payload.jointOwnership,false);assert.deepEqual(await h.saved(CAR),canonical);assert.deepEqual((await read(second)).slots,['family']);
  });
  await check('a family write failure rolls back signature, identity, ownership, receipt and canonical insert',async()=>{
   await h.raw("create function public.conditional_document_test_failure() returns trigger language plpgsql as $$begin if new.slot='family' then raise exception 'synthetic family failure';end if;return new;end$$");
   await h.raw('create trigger conditional_document_test_fail before insert on snote_intake_private.id_images for each row execute function public.conditional_document_test_failure()');
   try{const link=await verified();await assert.rejects(()=>submit(link,true,{owner:DOCUMENT,family:DOCUMENT}),/synthetic family failure/);const row=await h.request(link);assert.equal(row.submitted_at,null);assert.equal(row.submission_payload,null);assert.equal(await h.saved(CAR),undefined);assert.deepEqual(await docs(link),[]);}
   finally{await h.raw('drop trigger conditional_document_test_fail on snote_intake_private.id_images');await h.raw('drop function public.conditional_document_test_failure()');}
  });
  await check('family reads retain owner, active membership, revocation and both 30-day checks',async()=>{
   const link=await verified();assert.equal((await submit(link,false,{family:DOCUMENT})).ok,true);
   assert.equal((await read(link,'family',RECIPIENT)).ok,false);assert.equal((await read(link,null)).ok,false);assert.equal((await read(link,'unknown')).ok,false);
   await h.raw('update public.zc_members set active=false where user_id=$1',[OWNER]);assert.equal((await read(link,'family')).ok,false);await h.raw('update public.zc_members set active=true where user_id=$1',[OWNER]);
   await h.raw('update public.snote_customer_intake set revoked_at=clock_timestamp() where id=$1',[link.id]);assert.equal((await read(link,'family')).ok,false);await h.raw('update public.snote_customer_intake set revoked_at=null where id=$1',[link.id]);
   await h.raw("update snote_intake_private.id_images set accepted_at=clock_timestamp()-interval '31 days' where intake_id=$1",[link.id]);assert.equal((await read(link,'family')).ok,false);assert.deepEqual((await read(link)).slots,[]);
   await h.raw('update snote_intake_private.id_images set accepted_at=clock_timestamp() where intake_id=$1',[link.id]);
   await h.raw("update public.snote_customer_intake set submitted_at=clock_timestamp()-interval '31 days' where id=$1",[link.id]);assert.equal((await read(link,'family')).ok,false);
  });
  await check('rollback and reapply retain completed metadata/ciphertext while removing/restoring modern writes',async()=>{
   const link=await verified();assert.equal((await submit(link,true,{family:DOCUMENT})).ok,true);const row=await h.request(link),cipher=await docs(link);
   await h.raw('select 1');await db.exec(fs.readFileSync(path.join(ROOT,'docs/sales-intake-conditional-documents-v2384-rollback.sql'),'utf8'));
   assert.equal(await h.value('select to_regprocedure($1) is null as value',[SIG]),true);assert.equal((await read(link,'family')).ok,true);assert.deepEqual(await h.request(link),row);assert.deepEqual(await docs(link),cipher);
   await apply();assert.equal(await h.value('select has_function_privilege($1,$2,$3) as value',['service_role',SIG,'EXECUTE']),true);assert.deepEqual(await h.request(link),row);assert.deepEqual(await docs(link),cipher);
   await h.raw('delete from public.snote_customer_intake where id=$1',[link.id]);assert.deepEqual(await docs(link),[]);
  });
  const evidence={suite:'sales-intake-conditional-documents-sql',syntheticOnly:true,passed,migrationSha256:hash(SQL())};
  if(process.env.SNOTE_CONDITIONAL_DOCUMENT_SQL_RECEIPT)fs.writeFileSync(process.env.SNOTE_CONDITIONAL_DOCUMENT_SQL_RECEIPT,JSON.stringify(evidence,null,2)+'\n');
  console.log(JSON.stringify(evidence));return evidence;
 }finally{await db.close();}
}
if(require.main===module)run().catch(error=>{console.error(error);process.exitCode=1;});
module.exports={run,FILE,SQL};
