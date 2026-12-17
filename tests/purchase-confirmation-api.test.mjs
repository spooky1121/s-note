import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac, createDecipheriv, hkdfSync } from 'node:crypto';
import { onRequest } from '../functions/api/purchase-confirmation.js';
import { getResidentEncryptionKeys } from '../functions/api/customer-intake.js';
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
const LEGACY_CUSTOMER={ownerName:'가상 차량 소유주',companyName:'',identityKind:'resident',identityNumber:'9001011234567',addressBase:'합성 광역시 가상대로 123',addressDetail:'101동 202호',bankName:'가상은행',bankAccount:'123456789012',bankHolder:'가상 예금주'};
const ACKS={issuance:true,exceptions:true,penalties:true};
// 2026-12-09 profiles: every owner confirmed the notice. Still readable and retryable, never a new pending submit.
const PREVIOUS_TAX_CUSTOMER={...LEGACY_CUSTOMER,bankHolder:LEGACY_CUSTOMER.ownerName,ownerType:'personal',taxNoticeVersion:'2026-12-09',taxAcknowledgements:ACKS};
const PREVIOUS_CUSTOMER={...PREVIOUS_TAX_CUSTOMER,carModel:'합성 차량 모델 520i'};
// 2026-12-17 profiles: personal owners skip the notice; sole proprietors give both numbers and confirm it.
const TAX_CUSTOMER={...LEGACY_CUSTOMER,bankHolder:LEGACY_CUSTOMER.ownerName,ownerType:'personal',taxNoticeVersion:'2026-12-17',taxAcknowledgements:null};
const CUSTOMER={...TAX_CUSTOMER,carModel:'합성 차량 모델 520i'};
const SOLE_CUSTOMER={...CUSTOMER,ownerType:'sole_business',identityKind:'business',identityNumber:'1028154742',residentNumber:'9001011234567',taxAcknowledgements:ACKS};
// Synthetic JPEG framing (SOF 100x100, SOS) — never a real photo.
const JPEG=Buffer.concat([Buffer.from('ffd8ffc00008080064006401ffda0002','hex'),Buffer.alloc(256,7),Buffer.from('ffd9','hex')]).toString('base64');
const docsFor=customer=>customer&&Object.hasOwn(customer,'taxNoticeVersion')&&customer.taxNoticeVersion==='2026-12-17'?{identity:JPEG,vehicle:JPEG,...(customer.ownerType!=='personal'?{business:JPEG}:{})}:undefined;
const submitV2=(patch={})=>{const customer=Object.hasOwn(patch,'customer')?patch.customer:{...CUSTOMER},documents=docsFor(customer);return submit({flowVersion:'purchase-v2',identityConsent:true,customer:{...CUSTOMER},...(documents?{documents}:{}),...patch});};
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
 if(name==='snote_purchase_list_archive')return response({ok:true,records:[completed()],nextCursor:null});
 if(name==='snote_purchase_read_v2')return response({ok:true,record:completed()});
 if(name==='snote_purchase_revoke')return response({ok:true});
 throw Error('Unexpected synthetic RPC '+name);
 };return state;}
const rpcCalls=s=>s.calls.filter(c=>c.target.origin===ENV.SUPABASE_URL),smsCalls=s=>s.calls.filter(c=>c.target.origin==='https://api.solapi.com');
function fixtureV2(t,hook){return fixture(t,async(e,s)=>{
 if(hook){const value=await hook(e,s);if(value)return value;}
 const name=e.target.pathname.split('/').at(-1);
 if(name==='snote_purchase_create_v2')return response({ok:true,...metadata(),created:true,flowVersion:'purchase-v2'});
 if(name==='snote_purchase_context')return response({ok:true,id:ID,snapshot:SNAPSHOT,sessionExpiresAt:EXPIRES,flowVersion:'purchase-v2'});
 if(name==='snote_purchase_verify')return response({ok:true,sessionExpiresAt:EXPIRES,snapshot:SNAPSHOT,flowVersion:'purchase-v2'});
 if(name==='snote_purchase_info')return response({ok:true,...metadata(),phoneMasked:'010-****-0001',flowVersion:'purchase-v2',customer:CUSTOMER});
 if(/^snote_purchase_submit_v[23]$/.test(name)){s.v2Submit=e.body;return response({ok:true,id:ID,recordId:RID,submittedAt:STAMP,alreadySubmitted:false});}
 if(name==='snote_purchase_read_v2')return response({ok:true,record:{...completed(),flowVersion:'purchase-v2',consentVersion:'purchase-v2',proof:{...completed().proof,consentVersion:'purchase-v2',customerHash:s.v2Submit?.p_customer_hash},customerCipher:s.v2Submit?.p_customer_cipher,customerHash:s.v2Submit?.p_customer_hash,tokenHash:hash(TOKEN),documentContext:{company:{name:'가상 상사',representative_name:'가상 대표'},vehicle:{plate:SNAPSHOT.plate,year:2026,vin:'SYNTHETICVIN'}}}});
});}

test('configuration-only health and middleware policy reveal no credentials and require no paid or DB calls',async t=>{
 const s=fixture(t);const get=await call(null,{method:'GET'});assert.equal(get.status,200);assert.equal(get.body.configured,true);assert.equal(get.body.flowVersion,'purchase-v2');assert.equal(get.body.customerDataConfigured,true);assert.equal(get.body.customerPolicyVersion,'purchase-owner-split-v1');for(const secret of Object.values(ENV).filter(v=>v.includes('synthetic')))assert(!JSON.stringify(get.body).includes(secret));assert.equal(s.calls.length,0);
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
 const s=fixture(t);const r=await call({action:'info',token:TOKEN},{auth:false});assert.equal(r.status,200);assert.deepEqual(Object.keys(r.body).sort(),['companyName','expiresAt','flowVersion','ok','ownerName','phoneMasked','status']);for(const privateValue of [SNAPSHOT.customerName,SNAPSHOT.plate,String(SNAPSHOT.amountWon),SNAPSHOT.phone,TOKEN])assert(!JSON.stringify(r.body).includes(privateValue));assert.equal(rpcCalls(s)[0].body.p_token_hash,hash(TOKEN));assert.equal(rpcCalls(s)[0].options.headers.apikey,ENV.SUPABASE_SERVICE_ROLE_KEY);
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

test('v2 creation selects the additive RPC and sends only the six-step redacted invitation',async t=>{
 const s=fixtureV2(t);const result=await call(create({flowVersion:'purchase-v2'}));assert.equal(result.status,200);assert.equal(result.body.request.flowVersion,'purchase-v2');assert(rpcCalls(s)[0].target.pathname.endsWith('/snote_purchase_create_v2'));
 const invitation=smsCalls(s)[0].body.message.text;for(const step of ['1. 휴대전화 인증','2. 소유주 정보 입력','3. 세금계산서 안내 확인','4. 차량대금 수령계좌 입력','5. 서명 및 개인정보 수집 동의','6. 완료'])assert(invitation.includes(step));for(const value of [CUSTOMER.ownerName,CUSTOMER.identityNumber,CUSTOMER.addressBase,CUSTOMER.bankAccount,SNAPSHOT.plate])assert(!invitation.includes(value));
});
test('v2 info remains redacted and verification negotiates the actual link flow without revealing customer data',async t=>{
 const s=fixtureV2(t);const info=await call({action:'info',token:TOKEN},{auth:false});assert.equal(info.body.flowVersion,'purchase-v2');assert(!info.body.customer);assert(!JSON.stringify(info.body).includes(CUSTOMER.ownerName));const verified=await call({action:'verify',token:TOKEN,challengeId:ID,code:'123456'},{auth:false});assert.equal(verified.body.flowVersion,'purchase-v2');assert.deepEqual(verified.body.snapshot,SNAPSHOT);assert(!verified.body.customer);assert(rpcCalls(s).every(c=>c.options.headers.apikey===ENV.SUPABASE_SERVICE_ROLE_KEY));
});
test('v2 requires both consents and validates every customer field before database or billed requests',async t=>{
 const s=fixtureV2(t);for(const patch of [{identityConsent:false},{identityConsent:undefined},{consent:false},{customer:null},{customer:{...CUSTOMER,phone:SNAPSHOT.phone}},{customer:{...CUSTOMER,ownerName:''}},{customer:{...CUSTOMER,identityNumber:'9913321234567'}},{customer:{...CUSTOMER,identityNumber:'9001019234567'}},{customer:{...CUSTOMER,identityNumber:'900101-1234567<script>'}},{customer:{...CUSTOMER,addressBase:'x'.repeat(241)}},{customer:{...CUSTOMER,bankAccount:'123ABC456'}},{customer:{...CUSTOMER,bankAccount:'12345'}},{customer:{...CUSTOMER,bankAccount:'1'.repeat(33)}},{customer:{...CUSTOMER,bankName:'은행\u0007'}},{customer:{...CUSTOMER,identityKind:'business',identityNumber:'0000000000',companyName:'상호'}}])assert.equal((await call(submitV2(patch),{auth:false})).status,400,JSON.stringify(patch));assert.equal(s.calls.length,0);
});
test('v2 encrypts all customer fields before SQL, authenticates ciphertext and returns them only after authorized explicit read',async t=>{
 const s=fixtureV2(t);const submitted=await call(submitV2({customer:{...CUSTOMER,identityNumber:'900101-1234567',bankAccount:'123-4567 89012'}}),{auth:false});assert.equal(submitted.status,200);const args=s.v2Submit;assert.match(args.p_customer_cipher,/^spc2\.[a-f0-9]{24}\.[a-f0-9]+$/);assert.equal(args.p_customer_hash,hmac(ENV.CUSTOMER_INTAKE_OTP_SECRET,'snote-purchase-customer:v2:'+JSON.stringify(CUSTOMER)));assert.equal(args.p_consent_version,'purchase-v2');for(const value of Object.values(CUSTOMER).filter(Boolean))assert(!JSON.stringify(args).includes(value),'Plaintext private field reached SQL');
 const read=await call({action:'read',id:ID});assert.equal(read.status,200,JSON.stringify(read.body));assert.deepEqual(read.body.record.customer,{...CUSTOMER,phone:SNAPSHOT.phone});assert.equal(read.body.record.documentContext.vehicle.year,'2026');assert.equal(read.body.record.documentContext.company.name,'가상 상사');for(const name of ['customerCipher','customerHash','tokenHash','sessionHash'])assert(!JSON.stringify(read.body).includes(name));assert(!JSON.stringify(submitted.body).includes(CUSTOMER.identityNumber));
 const rpc=rpcCalls(s).at(-1);assert.equal(rpc.options.headers.Authorization,'Bearer '+JWT);assert.equal((await call({action:'read',id:ID},{auth:false})).status,401);
});
test('v2 ciphertext is randomized but its keyed retry digest is stable across exact submissions',async t=>{
 const s=fixtureV2(t);assert.equal((await call(submitV2(),{auth:false})).status,200);const first={...s.v2Submit};assert.equal((await call(submitV2(),{auth:false})).status,200);assert.notEqual(s.v2Submit.p_customer_cipher,first.p_customer_cipher);assert.equal(s.v2Submit.p_customer_hash,first.p_customer_hash);assert.equal((await call(submitV2({customer:{...CUSTOMER,bankAccount:'999999123456'}}),{auth:false})).status,200);assert.notEqual(s.v2Submit.p_customer_hash,first.p_customer_hash);assert.equal(smsCalls(s).length,0);
});
test('v2 exact retry can complete after the live context closes without reopening any customer information',async t=>{
 const s=fixtureV2(t,e=>e.target.pathname.endsWith('/snote_purchase_context')?response({ok:false,code:'ALREADY_SUBMITTED'}):/\/snote_purchase_submit_v[23]$/.test(e.target.pathname)?response({ok:true,id:ID,recordId:RID,submittedAt:STAMP,alreadySubmitted:true}):null);const result=await call(submitV2(),{auth:false});assert.equal(result.status,200);assert.equal(result.body.alreadySubmitted,true);assert.equal(rpcCalls(s).length,2);assert(!JSON.stringify(result.body).includes(CUSTOMER.ownerName));
});
test('v2 cannot be submitted through a legacy context and legacy submissions cannot bypass the customer wizard',async t=>{
 fixture(t);assert.equal((await call(submitV2(),{auth:false})).status,400);fixtureV2(t);assert.equal((await call(submit(),{auth:false})).status,400);assert.equal((await call(submit({customer:CUSTOMER}),{auth:false})).status,400);
});
test('v2 pending requests expose blank customer detail and ciphertext, AAD or digest tampering fails closed',async t=>{
 let mode='pending';const s=fixtureV2(t,e=>{
  if(!e.target.pathname.endsWith('/snote_purchase_read_v2'))return null;
  if(mode==='pending')return response({ok:true,record:{...SNAPSHOT,...metadata(),requestId:ID,createdAt:STAMP,submittedAt:null,revokedAt:null,consentVersion:null,flowVersion:'purchase-v2',customerCipher:'PRIVATE_PENDING_CIPHER'}});
  const r={...completed(),flowVersion:'purchase-v2',consentVersion:'purchase-v2',proof:{...completed().proof,consentVersion:'purchase-v2'},customerCipher:s.v2Submit.p_customer_cipher,customerHash:s.v2Submit.p_customer_hash,tokenHash:hash(TOKEN)};
  if(mode==='cipher')r.customerCipher=r.customerCipher.slice(0,-1)+(r.customerCipher.endsWith('0')?'1':'0');if(mode==='aad')r.tokenHash='c'.repeat(64);if(mode==='hash')r.customerHash='0'.repeat(64);return response({ok:true,record:r});
 });
 const pending=await call({action:'read',id:ID});assert.equal(pending.status,200);assert.equal(pending.body.record.customer,null);assert(!pending.body.record.signature);assert(!JSON.stringify(pending.body).includes('PRIVATE_PENDING_CIPHER'));assert.equal((await call(submitV2(),{auth:false})).status,200);for(mode of ['cipher','aad','hash']){const read=await call({action:'read',id:RID});assert.equal(read.status,502);assert(!JSON.stringify(read.body).includes(CUSTOMER.ownerName));}
});
test('v2 business identity checksum and receiving account normalize without losing precision',async t=>{
 const s=fixtureV2(t);const business={...SOLE_CUSTOMER,identityNumber:'102-81-54742',companyName:'가상 자동차'};assert.equal((await call(submitV2({customer:business}),{auth:false})).status,200);const read=await call({action:'read',id:RID});assert.equal(read.status,200);assert.equal(read.body.record.customer.identityNumber,'1028154742');assert.equal(read.body.record.customer.companyName,business.companyName);assert.equal(read.body.record.customer.bankAccount,CUSTOMER.bankAccount);
 assert.equal((await call(submitV2({customer:{...business,identityNumber:'1028154743'}}),{auth:false})).status,400);
});
test('pending customer policy is advertised and old or partial profiles cannot create a new signed record',async t=>{
 const s=fixtureV2(t);const info=await call({action:'info',token:TOKEN},{auth:false}),verified=await call({action:'verify',token:TOKEN,challengeId:ID,code:'123456'},{auth:false});assert.equal(info.body.customerPolicyVersion,'purchase-owner-split-v1');assert.equal(verified.body.customerPolicyVersion,'purchase-owner-split-v1');
 const before=s.calls.length,legacy=await call(submitV2({customer:LEGACY_CUSTOMER}),{auth:false});assert.equal(legacy.status,409);assert.equal(legacy.body.code,'CUSTOMER_FORM_UPDATED');assert.equal(s.calls.length,before+1);assert(!rpcCalls(s).some(c=>c.target.pathname.endsWith('/snote_purchase_submit_v2')));
 for(const customer of [{...LEGACY_CUSTOMER,ownerType:'personal'},{...CUSTOMER,taxNoticeVersion:'old-version'},{...CUSTOMER,taxAcknowledgements:undefined}])assert.equal((await call(submitV2({customer}),{auth:false})).body.code,'CUSTOMER_FORM_UPDATED');assert.equal(smsCalls(s).length,0);
});
test('every tax acknowledgement is independently required as a boolean true and unknown notice fields are rejected',async t=>{
 const s=fixtureV2(t);for(const key of ['issuance','exceptions','penalties'])for(const value of [false,'true',1,null,undefined]){const result=await call(submitV2({customer:{...CUSTOMER,taxAcknowledgements:{...CUSTOMER.taxAcknowledgements,[key]:value}}}),{auth:false});assert.equal(result.status,400,key+':'+value);assert.equal(result.body.code,'VALIDATION_ERROR');}
 for(const patch of [{taxAcknowledgements:{...CUSTOMER.taxAcknowledgements,extra:true}},{ownerType:'business'},{ownerType:'personal',identityKind:'business',identityNumber:'1028154742'}])assert.equal((await call(submitV2({customer:{...CUSTOMER,...patch}}),{auth:false})).status,400);assert.equal((await call(submitV2({customerPolicyVersion:'purchase-owner-split-v1'}),{auth:false})).status,400);assert.equal(s.calls.length,0);
});
test('2026-12-17 owner split: personal skips the tax notice, sole proprietors give both numbers, old profiles stay readable',async t=>{
 const s=fixtureV2(t);
 for(const customer of [CUSTOMER,SOLE_CUSTOMER,{...SOLE_CUSTOMER,companyName:''},{...SOLE_CUSTOMER,residentNumber:'900101-1234567'}])assert.equal((await call(submitV2({customer}),{auth:false})).status,200,JSON.stringify(customer.ownerType));
 for(const customer of [{...CUSTOMER,taxAcknowledgements:ACKS},{...CUSTOMER,taxAcknowledgements:{}},{...CUSTOMER,companyName:'가상 상호'},{...CUSTOMER,residentNumber:'9001011234567'},{...SOLE_CUSTOMER,taxAcknowledgements:null},{...SOLE_CUSTOMER,taxAcknowledgements:{...ACKS,penalties:false}},(({residentNumber,...rest})=>rest)(SOLE_CUSTOMER),{...SOLE_CUSTOMER,residentNumber:'9013011234567'},{...SOLE_CUSTOMER,residentNumber:''},{...SOLE_CUSTOMER,identityKind:'resident',identityNumber:'9001011234567'}]){const result=await call(submitV2({customer}),{auth:false});assert.equal(result.status,400,JSON.stringify(customer));assert.equal(result.body.code,'VALIDATION_ERROR');}
 // A pending link can no longer sign the previous form; only an exact completed retry may present it.
 for(const customer of [PREVIOUS_CUSTOMER,{...PREVIOUS_CUSTOMER,ownerType:'sole_business',identityKind:'business',identityNumber:'1028154742',companyName:'가상 자동차'}])assert.equal((await call(submitV2({customer}),{auth:false})).body.code,'CUSTOMER_FORM_UPDATED');
 assert.equal((await call(submitV2({customer:SOLE_CUSTOMER}),{auth:false})).status,200);const stored=s.v2Submit;const read=await call({action:'read',id:RID});assert.equal(read.status,200);const c=read.body.record.customer;
 assert.equal(c.ownerType,'sole_business');assert.equal(c.identityNumber,'1028154742');assert.equal(c.residentNumber,undefined,'The extra resident number never leaves the server');assert.equal(c.residentNumberOnFile,true);assert.deepEqual(c.taxAcknowledgements,ACKS);assert.equal(c.taxNoticeVersion,'2026-12-17');
 assert.deepEqual(Object.keys(JSON.parse(JSON.stringify(c))).slice(0,14),['ownerName','companyName','identityKind','identityNumber','addressBase','addressDetail','bankName','bankAccount','bankHolder','ownerType','taxNoticeVersion','taxAcknowledgements','carModel','residentNumberOnFile']);
 assert.ok(stored.p_customer_hash&&!JSON.stringify(stored).includes('9001011234567'),'Both numbers stay inside the ciphertext');
 assert.equal(smsCalls(s).length,0);
});
test('personal and sole owners match owner name while corporations match the complete legal company name',async t=>{
 const s=fixtureV2(t);const sole={...SOLE_CUSTOMER,companyName:'합성 자동차'},corporation=(({residentNumber,...rest})=>({...rest,ownerType:'corporation',bankHolder:sole.companyName}))(sole);
 for(const customer of [CUSTOMER,sole,corporation,{...CUSTOMER,ownerName:'ＡＢ 홍길동',bankHolder:'AB\u00a0홍\u2003길동'},{...corporation,companyName:'가'.repeat(100),bankHolder:'가'.repeat(100)}])assert.equal((await call(submitV2({customer}),{auth:false})).status,200);
 for(const customer of [{...CUSTOMER,bankHolder:'다른 예금주'},{...sole,bankHolder:sole.companyName},{...corporation,bankHolder:corporation.ownerName},{...corporation,bankHolder:corporation.companyName+'(주)'},{...CUSTOMER,bankHolder:CUSTOMER.ownerName.slice(0,-1)},{...CUSTOMER,bankHolder:CUSTOMER.ownerName+'\u200b'}]){const result=await call(submitV2({customer}),{auth:false});assert.equal(result.status,400);assert.equal(result.body.code,'BANK_HOLDER_MISMATCH');}
 assert.equal(smsCalls(s).length,0);
});
test('old completed v2 canonical payloads retain decryption and exact retry without acquiring new policy defaults',async t=>{
 let pretendNew=false;const s=fixtureV2(t,e=>e.target.pathname.endsWith('/snote_purchase_context')?response({ok:false,code:'ALREADY_SUBMITTED'}):/\/snote_purchase_submit_v[23]$/.test(e.target.pathname)?((s.v2Submit=e.body),response({ok:true,id:ID,recordId:RID,submittedAt:STAMP,alreadySubmitted:!pretendNew})):null);
 const retry=await call(submitV2({customer:LEGACY_CUSTOMER}),{auth:false});assert.equal(retry.status,200);assert.equal(retry.body.alreadySubmitted,true);assert.equal(s.v2Submit.p_customer_hash,hmac(ENV.CUSTOMER_INTAKE_OTP_SECRET,'snote-purchase-customer:v2:'+JSON.stringify(LEGACY_CUSTOMER)));const read=await call({action:'read',id:RID});assert.equal(read.status,200);assert.deepEqual(read.body.record.customer,{...LEGACY_CUSTOMER,phone:SNAPSHOT.phone});for(const key of ['ownerType','taxNoticeVersion','taxAcknowledgements'])assert(!Object.hasOwn(read.body.record.customer,key));
 pretendNew=true;const invalid=await call(submitV2({customer:LEGACY_CUSTOMER}),{auth:false});assert.equal(invalid.status,502);assert(!invalid.body.recordId);assert.equal(smsCalls(s).length,0);
});
test('car model belongs only to the customer profile and missing or invalid pending input cannot reach submit',async t=>{
 const s=fixtureV2(t);const missing=await call(submitV2({customer:TAX_CUSTOMER}),{auth:false});assert.equal(missing.status,409);assert.equal(missing.body.code,'CUSTOMER_FORM_UPDATED');assert.equal(rpcCalls(s).length,1);assert(rpcCalls(s)[0].target.pathname.endsWith('/snote_purchase_context'));
 const before=s.calls.length;for(const carModel of ['', '   ', '가'.repeat(201), '😀'.repeat(101), '차량\u0007이름', '차량\n이름', null, 520, {}])assert.equal((await call(submitV2({customer:{...CUSTOMER,carModel}}),{auth:false})).status,400);assert.equal(s.calls.length,before);
 for(const patch of [{carModel:'고객 차명'},{snapshot:{...SNAPSHOT,carModel:'고객 차명'}}])assert.equal((await call(create(patch))).status,400);assert.equal(s.calls.length,before);assert.equal(smsCalls(s).length,0);
});
test('customer model is normalized, authenticated and returned without modifying the inventory document model',async t=>{
 const s=fixtureV2(t);for(const [input,expected]of [['  현대 520i  ','현대 520i'],['😀'.repeat(100),'😀'.repeat(100)],['<img src=x onerror=alert(1)>','<img src=x onerror=alert(1)>']]){const result=await call(submitV2({customer:{...CUSTOMER,carModel:input}}),{auth:false});assert.equal(result.status,200);assert.equal(s.v2Submit.p_customer_hash,hmac(ENV.CUSTOMER_INTAKE_OTP_SECRET,'snote-purchase-customer:v2:'+JSON.stringify({...CUSTOMER,carModel:expected})));assert(!JSON.stringify(s.v2Submit).includes(expected));const read=await call({action:'read',id:RID});assert.equal(read.status,200);assert.equal(read.body.record.customer.carModel,expected);assert.equal(read.body.record.documentContext.vehicle.model,'');assert(!Object.hasOwn(read.body.record,'carModel'));}
 assert.equal(smsCalls(s).length,0);
});
test('pre-model tax customer ciphertext keeps its original canonical digest and exact completed retry',async t=>{
 let pretendNew=false;const s=fixtureV2(t,e=>e.target.pathname.endsWith('/snote_purchase_context')?response({ok:false,code:'ALREADY_SUBMITTED'}):/\/snote_purchase_submit_v[23]$/.test(e.target.pathname)?((s.v2Submit=e.body),response({ok:true,id:ID,recordId:RID,submittedAt:STAMP,alreadySubmitted:!pretendNew})):null);
 const body=submitV2({customer:TAX_CUSTOMER}),retry=await call(body,{auth:false});assert.equal(retry.status,200);assert.equal(retry.body.alreadySubmitted,true);assert.equal(s.v2Submit.p_customer_hash,hmac(ENV.CUSTOMER_INTAKE_OTP_SECRET,'snote-purchase-customer:v2:'+JSON.stringify(TAX_CUSTOMER)));const read=await call({action:'read',id:RID});assert.equal(read.status,200);assert.deepEqual(read.body.record.customer,{...TAX_CUSTOMER,phone:SNAPSHOT.phone});assert(!Object.hasOwn(read.body.record.customer,'carModel'));
 pretendNew=true;assert.equal((await call(body,{auth:false})).status,502);assert.equal(smsCalls(s).length,0);
});
test('optional signed vehicle details preserve absence, explicit blanks and zero with a fixed authenticated field order',async t=>{
 const s=fixtureV2(t),keys=await getResidentEncryptionKeys(ENV),key=hkdfSync('sha256',keys.key,Buffer.from('snote-purchase-customer:v2:hkdf-salt'),Buffer.from('snote-purchase-customer:v2:aes-256-gcm'),32);
 for(const [extra,canonical]of [
  [{},{}],
  [{carYear:'',carMileageKm:null,carColor:''},{carYear:'',carMileageKm:null,carColor:''}],
  [{carColor:'  흰색  ',carMileageKm:0,carYear:' 2024-03 '},{carYear:'2024-03',carMileageKm:0,carColor:'흰색'}],
  [{carYear:'1970',carMileageKm:9999999,carColor:'가'.repeat(60)},{carYear:'1970',carMileageKm:9999999,carColor:'가'.repeat(60)}],
  [{carYear:'2035-12'},{carYear:'2035-12'}],
  [{carColor:'😀'.repeat(30)},{carColor:'😀'.repeat(30)}]
 ]){
  assert.equal((await call(submitV2({customer:{...CUSTOMER,...extra}}),{auth:false})).status,200);
  const expected={...CUSTOMER,...canonical},clear=JSON.stringify(expected),[,iv,encrypted]=s.v2Submit.p_customer_cipher.split('.'),bytes=Buffer.from(encrypted,'hex'),decipher=createDecipheriv('aes-256-gcm',key,Buffer.from(iv,'hex'));decipher.setAAD(Buffer.from('snote-purchase-customer:v2:'+hash(TOKEN)));decipher.setAuthTag(bytes.subarray(-16));assert.equal(Buffer.concat([decipher.update(bytes.subarray(0,-16)),decipher.final()]).toString('utf8'),clear);assert.equal(s.v2Submit.p_customer_hash,hmac(ENV.CUSTOMER_INTAKE_OTP_SECRET,'snote-purchase-customer:v2:'+clear));
  const read=await call({action:'read',id:RID});assert.equal(read.status,200);assert.deepEqual(read.body.record.customer,{...expected,phone:SNAPSHOT.phone});assert.equal(read.body.record.documentContext.vehicle.year,'2026');for(const field of ['carYear','carMileageKm','carColor'])assert.equal(Object.hasOwn(read.body.record.customer,field),Object.hasOwn(extra,field));
 }
 assert.equal(smsCalls(s).length,0);
});
test('optional vehicle detail validation rejects invalid types, ranges, controls and staff snapshot injection before upstream work',async t=>{
 const s=fixtureV2(t);
 for(const [key,values]of Object.entries({carYear:[null,2024,'1969','2036','2024-00','2024-13','24','2024/03','2024-3','2024\n'],carMileageKm:['0','1234',-1,1.1,10000000,{},true],carColor:[null,0,{},'가'.repeat(61),'😀'.repeat(31),'검정\u007f','검정\n']}))for(const value of values){const r=await call(submitV2({customer:{...CUSTOMER,[key]:value}}),{auth:false});assert.equal(r.status,400,key+':'+JSON.stringify(value));assert.equal(r.body.code,'VALIDATION_ERROR');}
 for(const field of ['carYear','carMileageKm','carColor'])assert.equal((await call(create({flowVersion:'purchase-v2',[field]:'2024'}))).status,400);assert.equal(s.calls.length,0);
});
test('previous model-only pending clients and completed retries retain their exact original profile hash',async t=>{
 let completed=false;const s=fixtureV2(t,e=>e.target.pathname.endsWith('/snote_purchase_context')&&completed?response({ok:false,code:'ALREADY_SUBMITTED'}):null);
 assert.equal((await call(submitV2(),{auth:false})).status,200);const original=s.v2Submit.p_customer_hash;assert.equal(original,hmac(ENV.CUSTOMER_INTAKE_OTP_SECRET,'snote-purchase-customer:v2:'+JSON.stringify(CUSTOMER)));
 completed=true;fixtureV2(t,e=>e.target.pathname.endsWith('/snote_purchase_context')?response({ok:false,code:'ALREADY_SUBMITTED'}):/\/snote_purchase_submit_v[23]$/.test(e.target.pathname)?((s.v2Submit=e.body),response({ok:true,id:ID,recordId:RID,submittedAt:STAMP,alreadySubmitted:true})):null);const retry=await call(submitV2(),{auth:false});assert.equal(retry.status,200);assert.equal(retry.body.alreadySubmitted,true);assert.equal(s.v2Submit.p_customer_hash,original);
});
test('staff document dealer phone accepts only canonical or explicit blank and never expands public or list responses',async t=>{
 let dealer={phone:'01099998888'};const s=fixtureV2(t,e=>e.target.pathname.endsWith('/snote_purchase_read_v2')?response({ok:true,record:{...completed(),flowVersion:'purchase-v2',consentVersion:'purchase-v2',proof:{...completed().proof,consentVersion:'purchase-v2'},customerCipher:s.v2Submit?.p_customer_cipher,customerHash:s.v2Submit?.p_customer_hash,tokenHash:hash(TOKEN),documentContext:{company:{name:'가상 상사'},vehicle:{plate:SNAPSHOT.plate},dealer}}}):null);
 await call(submitV2(),{auth:false});for(const number of ['01099998888','0111234567','']){dealer={phone:number};const read=await call({action:'read',id:RID});assert.equal(read.status,200);assert.deepEqual(read.body.record.documentContext.dealer,dealer);}
 for(dealer of [{phone:'02-123-4567'},{phone:'010-9999-8888'},{phone:123},{phone:null},{phone:'01099998888',other:'PRIVATE'}]){const read=await call({action:'read',id:RID});assert.equal(read.status,502);assert(!JSON.stringify(read.body).includes('01099998888'));}
 const publicInfo=await call({action:'info',token:TOKEN},{auth:false}),list=await call({action:'list',status:'completed'});assert(!JSON.stringify(publicInfo.body).includes('dealer'));assert(!JSON.stringify(list.body).includes('documentContext'));assert.equal(smsCalls(s).length,0);
});

test('owner archive/list API forwards scoped metadata and bearer authority without paid calls or document leakage',async t=>{
 const s=fixture(t,e=>{if(e.target.pathname.endsWith('/snote_purchase_list_archive'))return response({ok:true,records:[{...completed(),archivedAt:e.body.p_archived?STAMP:null,archiveVersion:e.body.p_archived?1:0}],nextCursor:null});if(e.target.pathname.endsWith('/snote_purchase_archive'))return response({ok:true,id:e.body.p_id,archived:e.body.p_archived,archivedAt:e.body.p_archived?STAMP:null,archiveVersion:e.body.p_expected_version+1,tokenHash:TOKEN,signature:SIGNATURE});});
 for(const archived of [false,true]){const r=await call({action:'list',status:'all',archived});assert.equal(r.status,200);assert.equal(r.body.archived,archived);assert.equal(r.body.records[0].archivedAt,archived?STAMP:null);assert.equal(rpcCalls(s).at(-1).body.p_archived,archived);assert(!r.body.records[0].signature);}
 for(const action of ['trash','restore']){const r=await call({action,id:RID,expectedVersion:1});assert.equal(r.status,200);assert.deepEqual(r.body,{ok:true,id:RID,archived:action==='trash',archivedAt:action==='trash'?STAMP:null,archiveVersion:2});const upstream=rpcCalls(s).at(-1);assert.deepEqual(upstream.body,{p_id:RID,p_archived:action==='trash',p_expected_version:1});assert.equal(upstream.options.headers.Authorization,'Bearer '+JWT);assert.equal(upstream.options.headers.apikey,ENV.SUPABASE_PUBLISHABLE_KEY);}
 assert.equal(smsCalls(s).length,0);assert(s.calls.every(e=>!e.target.pathname.includes('revoke')&&!e.target.pathname.includes('submit')));
});
test('archive actions reject unauthenticated, cross-origin, injected scope and malformed state before upstream',async t=>{
 const s=fixture(t);for(const action of ['trash','restore']){assert.equal((await call({action,id:RID,expectedVersion:0},{auth:false})).status,401);assert.equal((await call({action,id:RID,expectedVersion:0},{origin:'https://evil.example',requestOrigin:ENV.CUSTOMER_INTAKE_PUBLIC_ORIGIN})).status,403);for(const patch of [{expectedVersion:null},{expectedVersion:-1},{expectedVersion:'0'},{expectedVersion:1.5},{expectedVersion:2147483648},{companyId:ID},{ownerId:ID},{id:'bad'},{id:RID}]){const payload={action,id:RID,expectedVersion:0,...patch};if(Object.keys(patch).length===1&&Object.hasOwn(patch,'id')&&patch.id===RID)delete payload.expectedVersion;assert.equal((await call(payload)).status,400);}}
 for(const archived of [null,0,'true',{},[]])assert.equal((await call({action:'list',archived})).status,400);assert.equal(s.calls.length,0);
});
test('archive compare-and-swap conflicts are explicit409 and never expose SQL diagnostics',async t=>{
 const s=fixture(t,e=>e.target.pathname.endsWith('/snote_purchase_archive')&&response({ok:false,code:'CONFLICT',message:'PRIVATE_SQL_CUSTOMER_DETAIL'}));const r=await call({action:'trash',id:RID,expectedVersion:0});assert.equal(r.status,409);assert.equal(r.body.code,'CONFLICT');assert(!JSON.stringify(r.body).includes('PRIVATE_SQL_CUSTOMER_DETAIL'));assert.equal(s.calls.length,1);assert.equal(smsCalls(s).length,0);
});
test('archive APIs fail closed for mismatched IDs, selected archive partition and malformed upstream state',async t=>{
 for(const bad of [{id:ID},{archived:false},{archivedAt:null},{archiveVersion:null},{archiveVersion:-1},{archiveVersion:'1'}]){fixture(t,e=>e.target.pathname.endsWith('/snote_purchase_archive')&&response({ok:true,id:RID,archived:true,archivedAt:STAMP,archiveVersion:1,...bad}));assert.equal((await call({action:'trash',id:RID,expectedVersion:0})).status,502);}
 for(const archivedAt of [null,undefined]){fixture(t,e=>e.target.pathname.endsWith('/snote_purchase_list_archive')&&response({ok:true,records:[{...completed(),archivedAt,archiveVersion:1}],nextCursor:null}));assert.equal((await call({action:'list',archived:true})).status,502);}
 fixture(t,e=>e.target.pathname.endsWith('/snote_purchase_list_archive')&&response({ok:true,records:[{...completed(),archivedAt:STAMP,archiveVersion:1}],nextCursor:null}));assert.equal((await call({action:'list',archived:false})).status,502);
});
test('2026-12-17 photos: ID card and vehicle registration always, business registration only for business owners; sealed, then read back only by the owner',async t=>{
 let stored=null;const s=fixtureV2(t,e=>{const name=e.target.pathname.split('/').at(-1);if(name==='snote_purchase_read_document'){assert.equal(e.options.headers.Authorization,'Bearer '+JWT);return e.body.p_slot==='list'?response({ok:true,id:RID,slots:Object.keys(stored).sort()}):response({ok:true,id:RID,slot:e.body.p_slot,tokenHash:hash(TOKEN),ciphertext:stored[e.body.p_slot]});}return null;});
 const bad=[{documents:undefined},{documents:{identity:JPEG}},{documents:{identity:JPEG,vehicle:JPEG,business:JPEG}},{documents:{identity:JPEG,vehicle:'not-a-jpeg'}},{customer:SOLE_CUSTOMER,documents:{identity:JPEG,vehicle:JPEG}},{documents:{identity:JPEG,vehicle:JPEG,extra:JPEG}}];
 for(const patch of bad){const body=submitV2(patch);if(patch.documents===undefined)delete body.documents;const r=await call(body,{auth:false});assert.equal(r.status,400,JSON.stringify(patch));}
 const ok=await call(submitV2({customer:SOLE_CUSTOMER}),{auth:false});assert.equal(ok.status,200,JSON.stringify(ok.body));stored=s.v2Submit.p_documents;
 assert.deepEqual(Object.keys(stored).sort(),['business','identity','vehicle']);assert.deepEqual(Object.keys(s.v2Submit.p_document_hashes).sort(),['business','identity','vehicle']);for(const value of Object.values(s.v2Submit.p_document_hashes))assert.match(value,/^[a-f0-9]{64}$/);const again=s.v2Submit.p_document_hashes;await call(submitV2({customer:SOLE_CUSTOMER}),{auth:false});assert.deepEqual(s.v2Submit.p_document_hashes,again,'Photo digests are stable across attempts');for(const value of Object.values(stored))assert.notEqual(value,JPEG,'Only ciphertext reaches SQL');
 const list=await call({action:'read-document',id:RID,slot:'list'});assert.equal(list.status,200);assert.deepEqual(list.body.slots,['business','identity','vehicle']);
 const image=await call({action:'read-document',id:RID,slot:'vehicle'});assert.equal(image.status,200);assert.equal(image.body.image,JPEG);
 assert.equal((await call({action:'read-document',id:RID,slot:'vehicle'},{auth:false})).status,401);assert.equal((await call({action:'read-document',id:RID,slot:'joint'})).status,400);
 stored={...stored,vehicle:stored.identity};assert.equal((await call({action:'read-document',id:RID,slot:'vehicle'})).status,502,'A ciphertext moved to another slot does not decrypt');
});
