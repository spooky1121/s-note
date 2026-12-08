'use strict';
// Real PostgreSQL functions/RLS on local PGlite; every account and row is synthetic.
// NODE_PATH=/workspace/work/deps/node_modules node tests/vehicle-share-recipient-pin.sql.cjs
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {createPermissionFixture,COMPANY,OWNER,RECIPIENT,UPLOADER,ADMIN}=require('./vehicle-share-permissions-db.cjs');
const {ACCOUNTANT,INACTIVE}=require('./recycle-bin-db.cjs');
const ROOT=path.resolve(__dirname,'..'),FILE='20261208142038_vehicle_share_recipient_pin.sql';
const read=name=>fs.readFileSync(path.join(ROOT,'supabase/migrations',name),'utf8');
const SQL=read(FILE),BASE=read('20261208125351_shared_vehicle_year_month.sql');
const OUT=process.env.SNOTE_RECIPIENT_PIN_ARTIFACTS||'/workspace/work/friend-alerts-and-sharing-v2317/recipient-pin';
const PIN="  if p_target is not null and v_target is distinct from p_target then raise exception 'RECIPIENT_CHANGED' using errcode='40001';end if;\n";
const functionSource=source=>source.slice(source.indexOf('create or replace function '),source.lastIndexOf('end;$$;')+'end;$$;'.length);
const sha=value=>crypto.createHash('sha256').update(value).digest('hex'),binding=value=>({invitationId:value.invitationId,version:value.version});

async function run(){
 const f=await createPermissionFixture(),{db,actor,call,state,reply}=f,checks=[];
 const q=async(sql,args=[])=>{await db.exec('reset role');return db.query(sql,args);};
 const metadata=async()=>(await q("select n.nspname,p.proname,p.prosecdef,p.provolatile,p.proconfig,p.proacl::text acl,p.proowner::regrole::text owner from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.proname in('vehicle_share_v2','snote_vehicle_share_v2') order by n.nspname,p.proname")).rows;
 const security=async()=>(await q("select jsonb_build_object('tables',(select jsonb_agg(jsonb_build_object('schema',n.nspname,'name',c.relname,'rls',c.relrowsecurity,'acl',c.relacl::text) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind='r' and n.nspname in('public','snote_private')),'policies',(select jsonb_agg(to_jsonb(p) order by p.schemaname,p.tablename,p.policyname) from pg_policies p where p.schemaname in('public','snote_private'))) value")).rows[0].value;
 const snapshot=async()=>({vehicle:await state(),rows:(await q("select jsonb_build_object('shares',(select coalesce(jsonb_agg(to_jsonb(s) order by invitation_id),'[]') from snote_private.vehicle_shares s),'notifications',(select coalesce(jsonb_agg(to_jsonb(n) order by id),'[]') from snote_private.vehicle_notifications n),'audits',(select coalesce(jsonb_agg(to_jsonb(a) order by id),'[]') from public.zc_audit a)) value")).rows[0].value});
 const denied=async(who,action,args,codes=['42501'],message=null)=>{
  const before=await snapshot();await actor(who,who?'authenticated':'anon');
  await assert.rejects(()=>call(action,args),error=>codes.includes(error.code)&&(!message||error.message===message));
  assert.deepEqual(await snapshot(),before,'Rejected request must change no vehicle, share, notification or audit');
 };
 const test=async(name,fn)=>{await fn();checks.push(name);console.log('PASS '+name);};
 const originalEmail=RECIPIENT+'@example.invalid',movedEmail=RECIPIENT+'+moved@example.invalid';
 try{
  await db.exec(read('20261121023339_shared_vehicle_detail_compat.sql'));await db.exec(BASE);
  await test('migration adds only the optional recipient pin and preserves records, ACLs, RLS and security settings',async()=>{
   assert.equal(functionSource(SQL).split(PIN).length,2);
   assert.equal(functionSource(SQL).replace(PIN,''),functionSource(BASE));
   const before=await snapshot(),meta=await metadata(),sec=await security();await db.exec(SQL);
   assert.deepEqual(await snapshot(),before);assert.deepEqual(await metadata(),meta);assert.deepEqual(await security(),sec);
   assert.equal(meta.find(x=>x.proname==='vehicle_share_v2').prosecdef,true);
   assert.equal(meta.find(x=>x.proname==='snote_vehicle_share_v2').prosecdef,false);
  });
  await test('matching selected UUID and case-insensitive email create the same pending consent-bound invitation',async()=>{
   await actor(OWNER);const result=await call('grant',{email:originalEmail.toUpperCase(),target:RECIPIENT,permission:'read'});
   assert.equal(result.recipientId,RECIPIENT);assert.equal(result.permission,'read');assert.equal(result.state,'pending');assert.equal(result.apiVersion,2);
   await denied(RECIPIENT,'read',{});await actor(OWNER);const outgoing=await call('outgoing');assert.equal(outgoing.length,1);assert.equal(outgoing[0].id,RECIPIENT);
  });
  await test('a mismatched pin rejects even an existing email grant before any audit or invitation mutation',async()=>{
   await denied(OWNER,'grant',{email:originalEmail,target:UPLOADER,permission:'read'},['40001'],'RECIPIENT_CHANGED');
   await denied(OWNER,'grant',{email:originalEmail,target:'99999999-9999-4999-8999-999999999999',permission:'read'},['40001'],'RECIPIENT_CHANGED');
  });
  await test('email reassignment cannot send a selected friend invitation to the replacement email owner',async()=>{
   await q('update auth.users set email=$1 where id=$2',[movedEmail,RECIPIENT]);
   await q('update auth.users set email=$1 where id=$2',[originalEmail,UPLOADER]);
   await denied(OWNER,'grant',{email:originalEmail,target:RECIPIENT,permission:'read'},['40001'],'RECIPIENT_CHANGED');
   const rows=(await q('select recipient_id from snote_private.vehicle_shares order by recipient_id')).rows;
   assert.deepEqual(rows,[{recipient_id:RECIPIENT}]);
  });
  await test('legacy email-only sharing still resolves the current account and refreshed matching pins work',async()=>{
   await actor(OWNER);const legacy=await call('grant',{email:originalEmail,permission:'read'});assert.equal(legacy.recipientId,UPLOADER);assert.equal(legacy.state,'pending');
   const pinned=await call('grant',{email:movedEmail,target:RECIPIENT,permission:'read'});assert.equal(pinned.recipientId,RECIPIENT);
   const currentOwner=await call('grant',{email:originalEmail,target:UPLOADER,permission:'read'});assert.equal(currentOwner.recipientId,UPLOADER);
  });
  await test('inactive, accountant and banned recipients remain unavailable with or without a matching pin',async()=>{
   for(const [setup,restore] of [
    [()=>q('update zc_members set active=false where user_id=$1',[RECIPIENT]),()=>q('update zc_members set active=true where user_id=$1',[RECIPIENT])],
    [()=>q("update zc_members set role='accountant' where user_id=$1",[RECIPIENT]),()=>q("update zc_members set role='dealer' where user_id=$1",[RECIPIENT])],
    [()=>q("update auth.users set banned_until=now()+interval '1 day' where id=$1",[RECIPIENT]),()=>q('update auth.users set banned_until=null where id=$1',[RECIPIENT])]
   ]){await setup();try{await denied(OWNER,'grant',{email:movedEmail,target:RECIPIENT,permission:'read'},['P0001'],'DEALER_NOT_FOUND');}finally{await restore();}}
  });
  await test('self sharing and unauthorized, inactive, accountant or anonymous grant actors stay forbidden',async()=>{
   for(const target of [null,OWNER])await denied(OWNER,'grant',{email:OWNER+'@example.invalid',target,permission:'read'},['22023'],'SELF_SHARE');
   for(const who of [RECIPIENT,UPLOADER,ACCOUNTANT,INACTIVE,null])await denied(who,'grant',{email:movedEmail,target:RECIPIENT,permission:'all'});
   await actor(ADMIN);const allowed=await call('grant',{email:movedEmail,target:RECIPIENT,permission:'read'});assert.equal(allowed.recipientId,RECIPIENT);
  });
  await test('all four permission modes retain recipient consent, redaction and edit/delete capability',async()=>{
   for(const permission of ['read','edit','delete','all']){
    await actor(OWNER);await call('revoke',{target:RECIPIENT});const grant=await call('grant',{email:movedEmail,target:RECIPIENT,permission});
    assert.equal(grant.permission,permission);assert.equal(grant.state,'pending');await denied(RECIPIENT,'read',{});
    await actor(RECIPIENT);await reply(grant.invitationId,grant.version);const loaded=await call('read');
    assert.equal(loaded.permission,permission);assert.equal(loaded.canEdit,['edit','all'].includes(permission));assert.equal(loaded.canDelete,['delete','all'].includes(permission));
    assert(!Object.hasOwn(loaded.car,'secretCustomer'));assert(!Object.hasOwn(loaded.car,'incomeSettlement'));assert(!JSON.stringify(loaded).includes('DO_NOT_EXPOSE_CUSTOMER'));
    if(!loaded.canEdit)await denied(RECIPIENT,'update',{expected:loaded.revision,patch:{year:'2025',yearMonth:'2025-01'},access:binding(loaded)});
   }
  });
  await test('accepted year/month edits retain CAS, invitation binding and complete unrelated owner JSON',async()=>{
   const before=await state();await actor(RECIPIENT);const loaded=await call('read');
   const saved=await call('update',{expected:loaded.revision,patch:{year:'2025',yearMonth:'2025-02'},access:binding(loaded)}),after=await state();
   assert.equal(saved.car.yearMonth,'2025-02');assert.equal(saved.revision,before.revision+1);assert.deepEqual(after.payload,[{...before.payload[0],year:'2025',yearMonth:'2025-02'},before.payload[1]]);
   await denied(RECIPIENT,'update',{expected:loaded.revision,patch:{yearMonth:'2025-03'},access:binding(loaded)},['40001']);
   await actor(OWNER);const out=(await call('outgoing')).find(x=>x.id===RECIPIENT);await call('permissions',{target:RECIPIENT,permission:'edit',access:binding(out)});
   await denied(RECIPIENT,'update',{expected:saved.revision,patch:{yearMonth:'2025-03'},access:binding(saved)},['40001']);
  });
  await test('reapplying the pin migration preserves existing invitations, permissions, data and secure metadata',async()=>{
   const before=await snapshot(),meta=await metadata(),sec=await security();await db.exec(SQL);
   assert.deepEqual(await snapshot(),before);assert.deepEqual(await metadata(),meta);assert.deepEqual(await security(),sec);
  });
  const result={ok:true,passed:checks.length,failed:0,syntheticOnly:true,productionReads:0,productionWrites:0,migration:FILE,migrationSHA256:sha(SQL),baselineSHA256:sha(BASE),testSHA256:sha(fs.readFileSync(__filename)),checks,limitations:['Single-backend PGlite verifies SQL behavior, access control and atomic failure; no multi-session concurrency or production calls.']};
  fs.mkdirSync(OUT,{recursive:true});fs.writeFileSync(path.join(OUT,'results.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
 }finally{await db.close();}
}
if(require.main===module)run().catch(error=>{console.error(error.stack);process.exitCode=1;});
module.exports={FILE,SQL};
