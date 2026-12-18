import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,createHash,randomUUID} from 'node:crypto';
import fs from 'node:fs';
import {onRequest} from '../functions/api/customer-intake.js';
import {sealPhotos,openPhoto} from '../functions/_shared/intake-photos.mjs';
import {inspectAPIRequest} from '../functions/_shared/api-security.js';
import {PHOTO_LIMIT,FORM_LIMIT} from '../functions/_shared/intake-limits.mjs';
import dbHarness from './customer-intake-after-trash.sql.cjs';
import actors from './vehicle-share-permissions-db.cjs';

// All identifiers, JPEGs, identity values and HTTP responses are synthetic.
// No production database, SMS provider or external HTTP service is contacted.
const origin='https://s-note.example',endpoint=origin+'/api/customer-intake';
const env={SUPABASE_URL:'https://intake-test.supabase.co',SUPABASE_PUBLISHABLE_KEY:'test-publishable',
 SUPABASE_SERVICE_ROLE_KEY:'test-service-role',CUSTOMER_INTAKE_PUBLIC_ORIGIN:origin,
 SOLAPI_API_KEY:'test-api-key',SOLAPI_API_SECRET:'test-api-secret',CUSTOMER_INTAKE_OTP_SECRET:'synthetic-only-otp-secret-at-least-32-characters'};
const token='a'.repeat(64),session='b'.repeat(64),jwt='synthetic.totallyfake.localtestonly';
const receipt={children:'two',business:'invoice',privacyConsent:true,insuranceConfirmed:true,delegationConfirmed:true,cashConfirmed:false,consentVersion:'receipt-v1'};
const customer={name:'가상 고객',addressBase:'합성시 테스트로',addressDetail:'101호',mailingBase:'',mailingDetail:'',sameAddress:true,
 phone:'01000000000',refundBank:'',refundAccount:'',refundHolder:'',receiptDetails:receipt};
const signature={version:1,strokes:[[[.1,.2],[.8,.7]]]};
const scope={ok:true,id:'12345678-1234-4234-8234-123456789abc',companyId:actors.COMPANY,ownerId:actors.OWNER,carId:'conditional-car',phone:customer.phone};
const base={action:'submit',flowVersion:'wizard-v1',token,session,vehicleConfirmed:true,consent:true,refundConsent:false,
 customer,rrn:'9001011'+'0'.repeat(6),rrnNoticeAccepted:true,signature,jointOwnership:false};
const hash=s=>createHash('sha256').update(s).digest('hex');
const jpeg=(size=128)=>Buffer.concat([Buffer.from('ffd8ffc00008080064006401ffda0002','hex'),randomBytes(size-18),Buffer.from('ffd9','hex')]).toString('base64');
async function call(data,{photos=false,auth=false}={}){
 const body=JSON.stringify(data),request=new Request(endpoint,{method:'POST',headers:{origin,'Content-Type':'application/json',
  'Content-Length':String(Buffer.byteLength(body)),...(photos?{'X-Snote-Photos':'1'}:{}),...(auth?{Authorization:'Bearer '+jwt}:{})},body});
 const response=inspectAPIRequest(request).response||await onRequest({request,env});
 return {status:response.status,data:await response.json()};
}
function mockSubmit(t){
 const calls=[];
 t.mock.method(globalThis,'fetch',async(url,init)=>{
  assert.equal(new URL(url).origin,env.SUPABASE_URL);
  const name=new URL(url).pathname.split('/').at(-1),args=JSON.parse(init.body);calls.push({name,args});
  if(name.startsWith('snote_intake_submit_context_'))return Response.json(scope);
  assert.match(name,/^snote_intake_submit_v[3456]$/);
  return Response.json({ok:true,submittedAt:'2026-12-18T00:00:00Z',canonicalApplied:true});
 });
 return calls;
}
test('modern no-photo selection reaches v6 with explicit false/true and a bound request id',async t=>{
 const calls=mockSubmit(t);
 for(const jointOwnership of [false,true]){
  assert.equal((await call({...base,jointOwnership})).status,200);
  assert.equal(calls.at(-2).name,'snote_intake_submit_context_v5');
  const saved=calls.at(-1);assert.equal(saved.name,'snote_intake_submit_v6');
  assert.equal(saved.args.p_joint_ownership,jointOwnership);assert.deepEqual(saved.args.p_documents,{});
  assert.equal(saved.args.p_request_id,scope.id);assert.deepEqual(saved.args.p_receipt_details,receipt);
 }
 const legacy={...base};delete legacy.jointOwnership;
 assert.equal((await call(legacy)).status,200);
 assert.equal(calls.at(-2).name,'snote_intake_submit_context_v3');assert.equal(calls.at(-1).name,'snote_intake_submit_v4');
 assert.equal(Object.hasOwn(calls.at(-1).args,'p_joint_ownership'),false);
});
test('server rejects hidden/ineligible uploads and wrong notice before any RPC',async t=>{
 const calls=mockSubmit(t),image=jpeg();
 const family={...base,photos:{family:image},photoNotice:'sales-docs-v3'};
 const legacyFamily={...family};delete legacyFamily.jointOwnership;
 const cases=[
  {...base,jointOwnership:'false'}, {...base,jointOwnership:null},
  {...family,customer:{...customer,receiptDetails:{...receipt,children:'none'}}},
  {...family,customer:{...customer,receiptDetails:{...receipt,children:null}}},
  {...family,customer:{...customer,receiptDetails:{...receipt,privacyConsent:false}}},
  {...family,photoNotice:'sales-docs-v2'},legacyFamily,
  {...base,photos:{joint:image},photoNotice:'id-photo-v1:joint-permission'},
  {...family,jointOwnership:true,photos:{family:image,joint:image}},
  {...family,photos:{family:image,business:image},customer:{...customer,receiptDetails:{...receipt,business:'cash',cashConfirmed:true}}},
  {...base,photoNotice:'sales-docs-v3'}
 ];
 for(const body of cases){
  const result=await call(body,{photos:Object.hasOwn(body,'photos')});
  assert.equal(result.status,400);assert.equal(result.data.code,'VALIDATION_ERROR');
 }
 assert.deepEqual(calls,[]);
});
test('family photo notice accepts either eligible child count, preserves legacy joint route, and rejects malformed JPEGs',async t=>{
 const calls=mockSubmit(t),image=jpeg();
 for(const children of ['two','three']){
  const result=await call({...base,photos:{family:image},photoNotice:'sales-docs-v3',customer:{...customer,receiptDetails:{...receipt,children}}},{photos:true});
  assert.equal(result.status,200,result.data.code);assert.equal(calls.at(-1).name,'snote_intake_submit_v6');
  assert.notEqual(calls.at(-1).args.p_documents.family,image);
 }
 const legacy={...base,photos:{joint:image},photoNotice:'id-photo-v1:joint-permission'};delete legacy.jointOwnership;
 assert.equal((await call(legacy,{photos:true})).status,200);assert.equal(calls.at(-1).name,'snote_intake_submit_v5');
 for(const photos of [{family:'bad!'},{family:image,unknown:image},{}]){
  const result=await call({...base,photos,photoNotice:Object.hasOwn(photos,'family')?'sales-docs-v3':'id-photo-v1'},{photos:true});
  assert.equal(result.status,400);assert.equal(result.data.code,'VALIDATION_ERROR');
 }
});
test('family ciphertext authenticates its slot and request context',async()=>{
 const key=randomBytes(32),image=jpeg(),sealed=await sealPhotos({family:image},scope,key);
 const row={...scope,slot:'family',ciphertext:sealed.family};
 assert.equal(await openPhoto(row,[key]),image);
 for(const altered of [{...row,slot:'owner'},{...row,id:randomUUID()},{...row,carId:'other-car'}]){
  await assert.rejects(()=>openPhoto(altered,[key]),/unavailable/);
 }
});
test('a missing v6 migration fails closed without losing the explicit ownership choice',async t=>{
 const calls=[];
 t.mock.method(globalThis,'fetch',async(url)=>{
  assert.equal(new URL(url).origin,env.SUPABASE_URL);
  const name=new URL(url).pathname.split('/').at(-1);calls.push(name);
  return name==='snote_intake_submit_context_v5'?Response.json(scope):Response.json({code:'PGRST202'},{status:404});
 });
 const result=await call(base);assert.equal(result.status,503);assert.equal(result.data.code,'DB_SETUP_REQUIRED');
 assert.deepEqual(calls,['snote_intake_submit_context_v5','snote_intake_submit_v6']);
});
test('four maximum JPEGs pass middleware, SQL and authorized dealer decryption without list bytes',async t=>{
 const h=await dbHarness.harness();t.after(()=>h.db.close());await h.apply();
 const migrations=new URL('../supabase/migrations/',import.meta.url);
 for(const suffix of ['sales_intake_id_images','sales_intake_business_document','sales_intake_conditional_documents']){
  const file=fs.readdirSync(migrations).find(s=>s.endsWith('_'+suffix+'.sql'));assert.ok(file,suffix);
  await h.db.exec(fs.readFileSync(new URL(file,migrations),'utf8'));
 }
 await h.addCar(scope.carId);
 const link=await h.rpc(actors.OWNER,'snote_intake_create',{p_car_id:scope.carId,p_phone:customer.phone,p_token_hash:hash(token)});
 assert.equal(link.ok,true);
 const challenge=randomUUID(),otp=hash('synthetic-otp');
 for(const [name,args] of [
  ['snote_intake_challenge_v3',{p_token_hash:hash(token),p_phone:customer.phone,p_challenge_id:challenge,p_otp_hash:otp}],
  ['snote_intake_delivery',{p_id:link.id,p_kind:'otp',p_challenge_id:challenge,p_status:'sent'}],
  ['snote_intake_verify',{p_token_hash:hash(token),p_challenge_id:challenge,p_otp_hash:otp,p_session_hash:hash(session)}]
 ])assert.equal((await h.service(name,args)).ok,true);
 let actor=actors.OWNER;
 t.mock.method(globalThis,'fetch',async(url,init)=>{
  assert.equal(new URL(url).origin,env.SUPABASE_URL);
  const name=new URL(url).pathname.split('/').at(-1),args=JSON.parse(init.body);
  return Response.json(new Headers(init.headers).get('authorization')==='Bearer '+jwt?await h.rpc(actor,name,args):await h.service(name,args));
 });
 const photos=Object.fromEntries(['owner','joint','business','family'].map(slot=>[slot,jpeg(552960)]));
 const body={...base,jointOwnership:true,photos,photoNotice:'sales-docs-v3:joint-permission'};
 assert.ok(Buffer.byteLength(JSON.stringify(body))>FORM_LIMIT+3*737280+128);
 assert.ok(Buffer.byteLength(JSON.stringify(body))<=PHOTO_LIMIT);
 const submitted=await call(body,{photos:true});assert.equal(submitted.status,200,submitted.data.code);
 const read=slot=>call({action:'read-photo',slot,id:link.id},{auth:true});
 assert.deepEqual((await read('list')).data,{ok:true,slots:['owner','joint','business','family']});
 for(const slot of Object.keys(photos))assert.equal((await read(slot)).data.jpeg,photos[slot]);
 const listed=await call({action:'list',carId:scope.carId},{auth:true});
 assert.equal(listed.data.requests[0].submission.jointOwnership,true);
 assert.equal(JSON.stringify(listed.data).includes(photos.family),false);
 assert.equal((await h.value('select count(*)::int as value from snote_intake_private.id_images')),4);
 assert.equal((await call(body,{photos:true})).data.alreadySubmitted,true);
 assert.equal((await h.value('select count(*)::int as value from snote_intake_private.id_images')),4);
 actor=actors.RECIPIENT;assert.equal((await read('family')).status,403);actor=actors.OWNER;
 await h.raw("update snote_intake_private.id_images set accepted_at=now()-interval '31 days'");
 assert.equal((await read('family')).status,403);
});
