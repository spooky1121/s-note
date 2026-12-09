import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { onRequest } from '../functions/api/purchase-confirmation.js';
import { API_POLICIES, inspectAPIRequest } from '../functions/_shared/api-security.js';

// Every upstream is intercepted. Never provide real credentials or a recipient.
const ENV = { SUPABASE_URL: 'https://purchase-fixture.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'synthetic-public',
  SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service', CUSTOMER_INTAKE_PUBLIC_ORIGIN: 'https://purchase.example',
  SOLAPI_API_KEY: 'synthetic-solapi-key', SOLAPI_API_SECRET: 'synthetic-solapi-secret', CUSTOMER_INTAKE_OTP_SECRET: 'synthetic-domain-separated-otp-secret-32-chars' };
const JWT='eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJzeW50aGV0aWMifQ.c3ludGhldGljLXNpZ25hdHVyZQ';
const ID='11111111-1111-4111-8111-111111111111',RID='22222222-2222-4222-8222-222222222222',REQUEST='33333333-3333-4333-8333-333333333333',SUBMIT='44444444-4444-4444-8444-444444444444';
const TOKEN='a'.repeat(64),SESSION='b'.repeat(64),STAMP='2026-12-09T08:00:00.000Z',EXPIRES='2026-12-10T08:00:00.000Z';
const SNAPSHOT={customerName:'가상 고객',plate:'서울12가3456',amountWon:12345678,phone:'01000000001'};
const SIGNATURE={version:1,strokes:[[[0.1,0.2],[0.5,0.7],[0.8,0.3]]]};
const hash=value=>createHash('sha256').update(value).digest('hex'),hmac=(key,value)=>createHmac('sha256',key).update(value).digest('hex');
const response=(body,status=200,headers={})=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json',...headers}});
const metadata=()=>({id:ID,status:'pending',deliveryStatus:'pending',expiresAt:EXPIRES,companyName:'가상 상사',ownerName:'가상 딜러'});
const completed=()=>({id:RID,requestId:ID,...SNAPSHOT,status:'completed',deliveryStatus:'sent',companyName:'가상 상사',ownerName:'가상 딜러',createdAt:STAMP,expiresAt:EXPIRES,submittedAt:STAMP,revokedAt:null,consentVersion:'purchase-v1',signature:SIGNATURE,
 proof:{version:1,purpose:'purchase_confirmation',consentVersion:'purchase-v1',snapshotHash:hash(JSON.stringify(SNAPSHOT)),verifiedAt:STAMP,signedAt:STAMP,submissionId:SUBMIT},tokenHash:TOKEN,sessionHash:SESSION,internalSecret:'PRIVATE_INTERNAL_FIELD'});
const create=(patch={})=>({action:'create',requestId:REQUEST,...SNAPSHOT,...patch});
const submit=(patch={})=>({action:'submit',token:TOKEN,session:SESSION,submissionId:SUBMIT,vehicleConfirmed:true,amountConfirmed:true,consent:true,signature:SIGNATURE,...patch});
async function call(body,{env=ENV,auth=true,method='POST',origin=ENV.CUSTOMER_INTAKE_PUBLIC_ORIGIN,requestOrigin=origin,headers={},raw}={}){
 const h={'Content-Type':'application/json',...headers};if(origin!==null)h.Origin=origin;if(auth)h.Authorization='Bearer '+JWT;
 const result=await onRequest({request:new Request(requestOrigin+'/api/purchase-confirmation',{method,headers:h,...(['GET','HEAD'].includes(method)?{}:{body:raw??JSON.stringify(body)})}),env});
 const data=await result.json();return{status:result.status,headers:result.headers,body:data};
}
function fixture(t,hook){if(!Object.hasOwn(t,'purchaseOriginalFetch')){t.purchaseOriginalFetch=globalThis.fetch;t.after(()=>{globalThis.fetch=t.purchaseOriginalFetch;});}const state={calls:[],sms:[],created:true,snapshot:SNAPSHOT};globalThis.fetch=async(url,options)=>{
 const target=new URL(url),body=JSON.parse(options.body),entry={target,options,body};state.calls.push(entry);assert.equal(options.redirect,'manual');assert(options.signal instanceof AbortSignal);
 if(hook){const value=await hook(entry,state);if(value)return value;}
 if(target.origin==='https://api.solapi.com'){state.sms.push(body);return response({statusCode:'2000',messageId:'SYNTHETIC_MESSAGE_ID'});}
 assert.equal(target.origin,ENV.SUPABASE_URL);const name=target.pathname.split('/').at(-1);
 if(name==='snote_purchase_create'){state.snapshot=body.p_snapshot;return response({ok:true,...metadata(),created:state.created});}
 if(name==='snote_purchase_delivery')return response({ok:true});
 if(name==='snote_purchase_info')return response({ok:true,...metadata(),phoneMasked:'010-****-0001',snapshot:SNAPSHOT,phone:SNAPSHOT.phone,tokenHash:TOKEN});
 if(name==='snote_purchase_challenge')return response({ok:true,id:ID,phone:body.p_phone,challengeId:body.p_challenge_id,expiresAt:STAMP});
 if(name==='snote_purchase_verify')return response({ok:true,sessionExpiresAt:EXPIRES,snapshot:state.snapshot});
 if(name==='snote_purchase_context')return response({ok:true,id:ID,snapshot:state.snapshot,sessionExpiresAt:EXPIRES});
 if(name==='snote_purchase_submit')return response({ok:true,id:ID,recordId:RID,submittedAt:STAMP,alreadySubmitted:false});
 if(name==='snote_purchase_list')return response({ok:true,records:[completed()],nextCursor:null});
 if(name==='snote_purchase_read')return response({ok:true,record:completed()});
 if(name==='snote_purchase_revoke')return response({ok:true});
 throw Error('Unexpected synthetic RPC '+name);
 };return state;}
const rpcCalls=s=>s.calls.filter(c=>c.target.origin===ENV.SUPABASE_URL),smsCalls=s=>s.calls.filter(c=>c.target.origin==='https://api.solapi.com');

test('configuration-only health and middleware policy reveal no credentials and require no paid or DB calls',async t=>{
 const s=fixture(t);const get=await call(null,{method:'GET'});assert.equal(get.status,200);assert.equal(get.body.configured,true);assert.equal(get.body.flowVersion,'purchase-v1');for(const secret of Object.values(ENV).filter(v=>v.includes('synthetic')))assert(!JSON.stringify(get.body).includes(secret));assert.equal(s.calls.length,0);
 const missing=await call(create(),{env:{}});assert.equal(missing.status,503);assert.equal(s.calls.length,0);assert.equal((await call(null,{method:'DELETE'})).status,405);assert.equal(API_POLICIES['/api/purchase-confirmation'].maximum,64*1024);
 assert.equal(inspectAPIRequest(new Request(ENV.CUSTOMER_INTAKE_PUBLIC_ORIGIN+'/api/purchase-confirmation',{method:'POST',headers:{Origin:ENV.CUSTOMER_INTAKE_PUBLIC_ORIGIN,'Content-Type':'application/json'},body:'{}'})).policy.publicPost,true);
});
test('cross-origin, same-site spoofing, invalid aliases and malformed action/auth are rejected before upstream work',async t=>{
 const s=fixture(t);for(const options of [{origin:'https://evil.example',requestOrigin:ENV.CUSTOMER_INTAKE_PUBLIC_ORIGIN},{headers:{'Sec-Fetch-Site':'same-site'}},{headers:{'Sec-Fetch-Site':'cross-site'}}])assert.equal((await call(create(),options)).status,403);
 for(const body of [{action:'__proto__'},create({tenantId:ID}),create({flowVersion:'wizard-v1'})])assert([400].includes((await call(body)).status));assert.equal((await call(create(),{auth:false})).status,401);assert.equal(s.calls.length,0);
});
test('new creation hashes the fragment token, preserves exact won units and sends one fixed-sender redacted invitation',async t=>{
 const s=fixture(t);const r=await call(create({customerName:'  가상 고객  ',plate:'서울 12가-3456'}));assert.equal(r.status,200);assert.equal(r.body.created,true);assert.equal(r.body.request.deliveryStatus,'sent');const raw=r.body.link.split('#')[1];assert.match(raw,/^[a-f0-9]{64}$/);assert.match(r.body.link,/\/purchase-confirmation\.html#[a-f0-9]{64}$/);assert(!r.body.link.includes('?'));
 const [created,delivery]=rpcCalls(s);assert.equal(created.body.p_request_id,REQUEST);assert.equal(created.body.p_token_hash,hash(raw));assert.deepEqual(created.body.p_snapshot,SNAPSHOT);assert.equal(created.options.headers.apikey,ENV.SUPABASE_PUBLISHABLE_KEY);assert.equal(created.options.headers.Authorization,'Bearer '+JWT);assert.equal(delivery.options.headers.apikey,ENV.SUPABASE_SERVICE_ROLE_KEY);
 const sms=smsCalls(s)[0];assert.equal(sms.body.message.from,'01096669997');assert.equal(sms.body.message.type,'LMS');assert(sms.body.message.text.includes(r.body.link));assert(sms.body.message.text.includes('가상 상사'));for(const privateValue of [SNAPSHOT.customerName,SNAPSHOT.plate,String(SNAPSHOT.amountWon),SNAPSHOT.phone])assert(!sms.body.message.text.includes(privateValue));assert.equal(smsCalls(s).length,1);
 const [,key,date,salt,signature]=/^HMAC-SHA256 apiKey=(.*), date=(.*), salt=(.*), signature=(.*)$/.exec(sms.options.headers.Authorization);assert.equal(key,ENV.SOLAPI_API_KEY);assert.equal(signature,hmac(ENV.SOLAPI_API_SECRET,date+salt));
});
test('a reused create request never reissues a link, resends SMS or updates delivery',async t=>{
 const s=fixture(t);s.created=false;const r=await call(create());assert.equal(r.status,200);assert.equal(r.body.created,false);assert(!Object.hasOwn(r.body,'link'));assert.equal(s.calls.length,1);assert.equal(smsCalls(s).length,0);
});
test('request ID reuse with changed terms is an explicit conflict without sending SMS',async t=>{
 const s=fixture(t,e=>e.target.pathname.endsWith('/snote_purchase_create')&&response({ok:false,code:'REQUEST_REUSED',message:'PRIVATE_DB_DETAIL'}));const r=await call(create());assert.equal(r.status,409);assert.equal(r.body.code,'REQUEST_REUSED');assert(!JSON.stringify(r.body).includes('PRIVATE_DB_DETAIL'));assert.equal(smsCalls(s).length,0);
});
test('new-only validation rejects money loss, raw controls, extra fields and malformed idempotency IDs without provider calls',async t=>{
 const s=fixture(t);for(const amountWon of [0,-1,1.1,'1234',1000000000001,Number.MAX_SAFE_INTEGER])assert.equal((await call(create({amountWon}))).status,400);for(const patch of [{customerName:'x'.repeat(61)},{customerName:'고객\u0007'},{plate:'ABCD'},{plate:'12가\n3456'},{plate:'x'.repeat(21)+'1'},{requestId:'invalid'},{phone:'not-phone'}])assert.equal((await call(create(patch))).status,400);assert.equal(s.calls.length,0);
});
test('an accepted-looking failed response or uncertain delivery keeps the new link but never auto-retries SMS',async t=>{
 for(const provider of [()=>response({statusCode:'2000',messageId:'SYNTHETIC_MESSAGE_ID'},401),()=>response({statusCode:'2000'}),()=>{throw Error('PRIVATE_NETWORK_FAILURE');}]){
  const s=fixture(t,e=>e.target.origin==='https://api.solapi.com'&&provider());const r=await call(create());assert.equal(r.status,200);assert.equal(r.body.created,true);assert.match(r.body.link,/#/);assert(['failed','unknown'].includes(r.body.request.deliveryStatus));assert(r.body.warning);assert.equal(smsCalls(s).length,1);
 }
});
test('upstream redirects never receive credentials or data and uncertainty does not repeat a paid request',async t=>{
 const s=fixture(t,e=>e.target.origin==='https://api.solapi.com'&&new Response(null,{status:302,headers:{Location:'https://evil.example/capture'}}));const r=await call(create());assert.equal(r.body.request.deliveryStatus,'unknown');assert.equal(smsCalls(s).length,1);assert(!s.calls.some(e=>e.target.origin==='https://evil.example'));
});
test('pre-OTP info exposes only masked public metadata even when DB returns full private fields',async t=>{
 const s=fixture(t);const r=await call({action:'info',token:TOKEN},{auth:false});assert.equal(r.status,200);assert.deepEqual(Object.keys(r.body).sort(),['companyName','expiresAt','ok','ownerName','phoneMasked','status']);for(const privateValue of [SNAPSHOT.customerName,SNAPSHOT.plate,String(SNAPSHOT.amountWon),SNAPSHOT.phone,TOKEN])assert(!JSON.stringify(r.body).includes(privateValue));assert.equal(rpcCalls(s)[0].body.p_token_hash,hash(TOKEN));assert.equal(rpcCalls(s)[0].options.headers.apikey,ENV.SUPABASE_SERVICE_ROLE_KEY);
});
test('malformed public metadata fails closed rather than exposing an unmasked phone',async t=>{
 fixture(t,e=>e.target.pathname.endsWith('/snote_purchase_info')&&response({ok:true,...metadata(),phoneMasked:SNAPSHOT.phone}));assert.equal((await call({action:'info',token:TOKEN},{auth:false})).status,502);
});
test('OTP reservation validates the entered recipient, domain-separates the hash and reports only a usable sent challenge',async t=>{
 const s=fixture(t);const r=await call({action:'send-code',token:TOKEN,phone:SNAPSHOT.phone},{auth:false});assert.equal(r.status,200);assert.equal(r.body.retryAfter,60);const reserved=rpcCalls(s)[0],sms=smsCalls(s)[0],code=/인증번호: (\d{6})/.exec(sms.body.message.text)[1];assert.equal(reserved.body.p_phone,SNAPSHOT.phone);assert.equal(reserved.body.p_otp_hash,hmac(ENV.CUSTOMER_INTAKE_OTP_SECRET,'purchase-v1:'+r.body.challengeId+':'+code));assert.equal(reserved.body.p_token_hash,hash(TOKEN));assert(!JSON.stringify(reserved.body).includes(code));assert(!JSON.stringify(r.body).includes(code));assert.equal(rpcCalls(s).at(-1).body.p_status,'sent');
});
test('SQL phone mismatch, quotas, wrong OTP and expired sessions propagate without exposing DB text or bypassing authority',async t=>{
 for(const [code,status,body]of [['VALIDATION_ERROR',400,{action:'send-code',token:TOKEN,phone:SNAPSHOT.phone}],['RATE_LIMITED',429,{action:'send-code',token:TOKEN,phone:SNAPSHOT.phone}],['INVALID_CODE',400,{action:'verify',token:TOKEN,challengeId:ID,code:'123456'}],['LOCKED',423,{action:'verify',token:TOKEN,challengeId:ID,code:'123456'}],['SESSION_EXPIRED',401,submit()]]){
  const s=fixture(t,()=>response({ok:false,code,message:'PRIVATE_SQL_DETAIL',retryAfter:60}));const r=await call(body,{auth:false});assert.equal(r.status,status);assert.equal(r.body.code,code);assert(!JSON.stringify(r.body).includes('PRIVATE_SQL_DETAIL'));assert.equal(smsCalls(s).length,0);
 }
});
test('uncertain OTP acknowledgement invalidates that challenge and never returns it or retries SMS',async t=>{
 const s=fixture(t,(e,s)=>e.target.pathname.endsWith('/snote_purchase_delivery')&&response({error:'PRIVATE_DB_FAILURE'},500));const r=await call({action:'send-code',token:TOKEN,phone:SNAPSHOT.phone},{auth:false});assert.equal(r.status,503);assert.equal(r.body.code,'SMS_SEND_UNKNOWN');assert(!r.body.challengeId);assert.equal(smsCalls(s).length,1);assert.equal(rpcCalls(s).at(-1).body.p_status,'unknown');
});
test('verified phone possession returns only the immutable snapshot and a hash-only server session',async t=>{
 const s=fixture(t);const r=await call({action:'verify',token:TOKEN,challengeId:ID,code:'123456'},{auth:false});assert.equal(r.status,200);assert.deepEqual(r.body.snapshot,SNAPSHOT);assert.match(r.body.session,/^[a-f0-9]{64}$/);const args=rpcCalls(s)[0].body;assert.equal(args.p_session_hash,hash(r.body.session));assert.equal(args.p_otp_hash,hmac(ENV.CUSTOMER_INTAKE_OTP_SECRET,'purchase-v1:'+ID+':123456'));assert(!JSON.stringify(args).includes(r.body.session));
});
test('submission verifies every explicit consent and bounded drawing before any DB request',async t=>{
 const s=fixture(t);for(const patch of [{vehicleConfirmed:false},{amountConfirmed:false},{consent:false},{signature:{version:1,strokes:[[[0,0],[0,0]]]}},{signature:{version:1,strokes:[[[0,0],[2,1]]]}},{signature:{version:1,strokes:Array.from({length:25},()=>[[0,0],[1,1]])}},{signature:{svg:'<svg/>'}},{customerName:'tampered'},{amountWon:1}])assert.equal((await call(submit(patch),{auth:false})).status,400);assert.equal((await call(submit({session:'invalid'}),{auth:false})).body.code,'SESSION_EXPIRED');assert.equal(s.calls.length,0);
});
test('successful and idempotent submissions use a live context and send only hashes, bounded evidence and the fixed consent version',async t=>{
 const s=fixture(t);const r=await call(submit(),{auth:false});assert.equal(r.status,200);assert.equal(r.body.recordId,RID);assert.equal(r.body.alreadySubmitted,false);const [context,submitted]=rpcCalls(s);assert.equal(context.target.pathname.split('/').at(-1),'snote_purchase_context');assert.equal(submitted.target.pathname.split('/').at(-1),'snote_purchase_submit');assert.deepEqual(submitted.body,{p_token_hash:hash(TOKEN),p_session_hash:hash(SESSION),p_submission_id:SUBMIT,p_signature:SIGNATURE,p_consent_version:'purchase-v1'});assert(!JSON.stringify(submitted.body).includes(SNAPSHOT.customerName));
});
test('authorized list/read sanitize signed evidence and prevent token, session, server-key or unrelated PII leakage',async t=>{
 const s=fixture(t);const listed=await call({action:'list',status:'completed',cursor:null});assert.equal(listed.status,200);assert.equal(listed.body.records[0].amountWon,SNAPSHOT.amountWon);assert(!listed.body.records[0].signature);const read=await call({action:'read',id:RID});assert.equal(read.status,200);assert.deepEqual(read.body.record.signature,SIGNATURE);assert.equal(read.body.record.proof.purpose,'purchase_confirmation');for(const r of [listed,read])for(const marker of [TOKEN,SESSION,'PRIVATE_INTERNAL_FIELD',ENV.SUPABASE_SERVICE_ROLE_KEY])assert(!JSON.stringify(r.body).includes(marker));for(const entry of rpcCalls(s))assert.equal(entry.options.headers.Authorization,'Bearer '+JWT);
 assert.equal((await call({action:'read',id:RID},{auth:false})).status,401);assert.equal((await call({action:'revoke',id:ID})).status,200);
});
test('an exact retry reaches atomic submit after the already-completed context closes, and cannot claim a new submission',async t=>{
 let pretendNew=false;
 const s=fixture(t,e=>e.target.pathname.endsWith('/snote_purchase_context')?response({ok:false,code:'ALREADY_SUBMITTED'}):e.target.pathname.endsWith('/snote_purchase_submit')?response({ok:true,id:ID,recordId:RID,submittedAt:STAMP,alreadySubmitted:!pretendNew}):null);
 const retried=await call(submit(),{auth:false});assert.equal(retried.status,200);assert.equal(retried.body.alreadySubmitted,true);assert.equal(rpcCalls(s).length,2);
 pretendNew=true;assert.equal((await call(submit(),{auth:false})).status,502);
});
test('only valid production aliases preserve their exact outgoing link origin',async t=>{
 fixture(t);const env={...ENV,CUSTOMER_INTAKE_PUBLIC_ORIGIN:'https://s-note.kr'};const r=await call(create(),{env,origin:'https://www.s-note.kr'});assert.equal(r.status,200);assert(r.body.link.startsWith('https://www.s-note.kr/purchase-confirmation.html#'));assert.equal((await call(create(),{env,origin:'https://preview.example'})).status,403);
});
test('oversized or unsupported bodies are rejected with no customer or billed provider work',async t=>{
 const s=fixture(t);assert.equal((await call(create(),{headers:{'Content-Type':'text/plain'}})).status,415);assert.equal((await call(create(),{raw:'x'.repeat(65537)})).status,413);assert.equal((await call(create(),{raw:'{broken'})).status,400);assert.equal(s.calls.length,0);
});
