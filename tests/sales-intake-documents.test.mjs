import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import {onRequest} from '../functions/api/customer-intake.js';
import {inspectAPIRequest} from '../functions/_shared/api-security.js';
import {PHOTO_LIMIT,FORM_LIMIT} from '../functions/_shared/intake-limits.mjs';
import dbHarness from './customer-intake-after-trash.sql.cjs';
import actors from './vehicle-share-permissions-db.cjs';

const origin='https://s-note.example', endpoint=origin+'/api/customer-intake';
const env={SUPABASE_URL:'https://intake-test.supabase.co',SUPABASE_PUBLISHABLE_KEY:'test-publishable',
 SUPABASE_SERVICE_ROLE_KEY:'test-service-role',CUSTOMER_INTAKE_PUBLIC_ORIGIN:origin,
 SOLAPI_API_KEY:'test-api-key',SOLAPI_API_SECRET:'test-api-secret',CUSTOMER_INTAKE_OTP_SECRET:'synthetic-only-office-otp-secret-at-least-32-characters'};
const {OWNER,RECIPIENT}=actors;
const hash=s=>createHash('sha256').update(s).digest('hex');
const receipt={children:'none',business:'invoice',privacyConsent:true,insuranceConfirmed:true,delegationConfirmed:true,cashConfirmed:false,consentVersion:'receipt-v1'};
const customer={name:'가상 고객',addressBase:'합성시 테스트로',addressDetail:'101호',mailingBase:'',mailingDetail:'',sameAddress:true,
 phone:'01000000000',refundBank:'',refundAccount:'',refundHolder:'',receiptDetails:receipt};
const request=(size,photos)=>new Request(endpoint,{method:'POST',headers:{origin,'Content-Type':'application/json','Content-Length':String(size),...(photos?{'X-Snote-Photos':'1'}:{})}});
const jwt='synthetic.totallyfake.localtestonly';
async function call(data,photos=false,auth=false){
 const body=JSON.stringify(data);
 const req=new Request(endpoint,{method:'POST',headers:{origin,'Content-Type':'application/json','Content-Length':String(Buffer.byteLength(body)),
  ...(photos?{'X-Snote-Photos':'1'}:{}),...(auth?{Authorization:'Bearer '+jwt}:{})},body});
 const res=inspectAPIRequest(req).response||await onRequest({request:req,env});
 return {status:res.status,data:await res.json()};
}
test('photo submission passes the common limit while non-photo and oversized forms stay bounded',async()=>{
 assert.equal(inspectAPIRequest(request(FORM_LIMIT+1,false)).response.status,413);
 assert.equal(inspectAPIRequest(request(PHOTO_LIMIT,true)).response,undefined);
 assert.equal(inspectAPIRequest(request(PHOTO_LIMIT+1,true)).response.status,413);
 assert.equal((await call({action:'info',flowVersion:'wizard-v1',photos:{}},true)).status,400);
 assert.equal((await call({action:'submit',flowVersion:'wizard-v1',photos:{},extra:'a'.repeat(FORM_LIMIT)},true)).status,413);
});
test('photo uploads can finish over a slower mobile connection and still validate the envelope',async()=>{
 const bytes=new TextEncoder().encode(JSON.stringify({action:'info',flowVersion:'wizard-v1',photos:{}}));
 let completed=false;
 const body=new ReadableStream({async start(controller){
   controller.enqueue(bytes.slice(0,5));
   await new Promise(done=>setTimeout(done,5300));
   completed=true;
   controller.enqueue(bytes.slice(5));
   controller.close();
 }});
 const req=new Request(endpoint,{method:'POST',headers:{origin,'Content-Type':'application/json','X-Snote-Photos':'1'},body,duplex:'half'});
 const result=await onRequest({request:req,env});
 assert.equal(result.status,400);
 assert.equal(completed,true);
 assert.equal((await result.json()).code,'INVALID_REQUEST');
});
test('signed customer submission through middleware, handler, real local SQL and dealer-only decryption',async t=>{
 const h=await dbHarness.harness();
 t.after(()=>h.db.close());
 await h.apply();
 const migrations=new URL('../supabase/migrations/',import.meta.url);
 for(const suffix of ['sales_intake_id_images','sales_intake_business_document']){
  const file=fs.readdirSync(migrations).find(s=>s.endsWith('_'+suffix+'.sql'));
  await h.db.exec(fs.readFileSync(new URL(file,migrations),'utf8'));
 }
 const car='document-car';await h.addCar(car);
 const token='d'.repeat(64),session='f'.repeat(64);
 const link=await h.rpc(OWNER,'snote_intake_create',{p_car_id:car,p_phone:customer.phone,p_token_hash:hash(token)});
 assert.equal(link.ok,true);
 const challenge=randomUUID(),otp=hash('synthetic-otp');
 for(const [name,args] of [
  ['snote_intake_challenge_v3',{p_token_hash:hash(token),p_phone:customer.phone,p_challenge_id:challenge,p_otp_hash:otp}],
  ['snote_intake_delivery',{p_id:link.id,p_kind:'otp',p_challenge_id:challenge,p_status:'sent'}],
  ['snote_intake_verify',{p_token_hash:hash(token),p_challenge_id:challenge,p_otp_hash:otp,p_session_hash:hash(session)}]
 ])assert.equal((await h.service(name,args)).ok,true);
 let actor=OWNER,sqlError;
 t.mock.method(globalThis,'fetch',async(url,init)=>{
  const u=new URL(url);
  assert.equal(u.origin,env.SUPABASE_URL);
  assert.match(u.pathname,/^\/rest\/v1\/rpc\/snote_intake_[a-z0-9_]+$/);
  const name=u.pathname.split('/').at(-1),args=JSON.parse(init.body);
  try{
   const result=new Headers(init.headers).get('authorization')==='Bearer '+jwt?await h.rpc(actor,name,args):await h.service(name,args);
   return Response.json(result);
  }catch(e){sqlError=e.code;return Response.json({code:e.code},{status:400});}
 });
 // Synthetic JPEG framing for the upper bound. Browser regression uses real JPEGs.
 const jpeg=()=>Buffer.concat([Buffer.from('ffd8ffc00008080064006401ffda0002','hex'),randomBytes(552942),Buffer.from('ffd9','hex')]).toString('base64');
 const photos={owner:jpeg(),joint:jpeg(),business:jpeg()};
 const body={action:'submit',flowVersion:'wizard-v1',token,session,vehicleConfirmed:true,consent:true,refundConsent:false,customer,rrn:'9001011'+'0'.repeat(6),
  rrnNoticeAccepted:true,signature:{version:1,strokes:[[[.1,.2],[.8,.7]]]},photos,photoNotice:'sales-docs-v2:joint-permission'};
 assert.equal((await call({...body,photoNotice:'id-photo-v1'},true)).status,400);
 assert.equal((await call({...body,customer:{...customer,receiptDetails:{...receipt,business:'cash'}}},true)).status,400);
 assert.equal((await call({...body,photos:{...photos,business:'bad!'}},true)).status,400);
 assert.equal((await h.request(link)).submitted_at,null);
 const result=await call(body,true);
 assert.equal(result.status,200,sqlError||result.data.code);
 assert.equal(result.data.ok,true);
 const read=slot=>call({action:'read-photo',slot,id:link.id},false,true);
 assert.deepEqual((await read('list')).data.slots,['owner','joint','business']);
 assert.equal((await h.value('select count(*)::int as value from snote_intake_private.id_images')),3);
 for(const slot of Object.keys(photos)){
  const loaded=await read(slot);assert.equal(loaded.status,200,loaded.data.code);
  assert.ok(loaded.data.jpeg===photos[slot]);
 }
 await call(body,true);
 assert.equal((await h.value('select count(*)::int as value from snote_intake_private.id_images')),3);
 actor=RECIPIENT;
 assert.equal((await read('business')).status,403);
 actor=OWNER;
 await h.raw("update snote_intake_private.id_images set accepted_at=now()-interval '31 days'");
 assert.equal((await read('business')).status,403);
 await h.raw('delete from public.snote_customer_intake where id=$1',[link.id]);
 assert.equal((await h.value('select count(*)::int as value from snote_intake_private.id_images')),0);
});
