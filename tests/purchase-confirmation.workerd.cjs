'use strict';
// Actual Cloudflare workerd execution. All upstream requests terminate in this
// in-process mock; no customer recipient, credentials or operating DB is used.
// NODE_PATH=<existing external runtime deps>/node_modules node tests/purchase-confirmation.workerd.cjs
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createHash,createHmac}=require('node:crypto');
const {build}=require('esbuild');
const {Miniflare,Response:RuntimeResponse,convertV4MiniflareOptions}=require('miniflare');
const SOURCE=path.resolve(__dirname,'../functions/api/purchase-confirmation.js'),OUT='/workspace/work/purchase-confirmation-v2329';
const ENV={SUPABASE_URL:'https://purchase-runtime.supabase.co',SUPABASE_PUBLISHABLE_KEY:'runtime-public',SUPABASE_SERVICE_ROLE_KEY:'runtime-service',CUSTOMER_INTAKE_PUBLIC_ORIGIN:'https://purchase-runtime.example',SOLAPI_API_KEY:'runtime-solapi-key',SOLAPI_API_SECRET:'runtime-solapi-secret',CUSTOMER_INTAKE_OTP_SECRET:'runtime-otp-secret-at-least-32-characters'};
const JWT='eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJzeW50aGV0aWMifQ.c3ludGhldGljLXNpZ25hdHVyZQ',ID='11111111-1111-4111-8111-111111111111',RID='22222222-2222-4222-8222-222222222222',REQ='33333333-3333-4333-8333-333333333333',SUB='44444444-4444-4444-8444-444444444444',TOKEN='ab'.repeat(32),STAMP='2026-12-09T08:00:00Z',EXP='2026-12-10T08:00:00Z';
const SNAPSHOT={customerName:'가상 매입고객',plate:'서울12가3456',amountWon:12345678,phone:'01000000001'},SIGNATURE={version:1,strokes:[[[0.1,0.2],[0.4,0.8],[0.9,0.3]]]},results=[];
const hash=v=>createHash('sha256').update(v).digest('hex');
const meta=()=>({id:ID,status:'pending',deliveryStatus:'pending',expiresAt:EXP,companyName:'런타임 상사',ownerName:'런타임 담당자'});
async function scenario(script,kind){const calls=[],state={created:false,submitted:false,sessionHash:null,code:null};
 const options={modules:true,script,compatibilityDate:'2026-10-24',bindings:ENV,cf:false,outboundService:async request=>{
  const url=new URL(request.url),body=await request.json();calls.push({url:url.href,body,auth:request.headers.get('Authorization'),key:request.headers.get('apikey')});assert(['https://api.solapi.com',ENV.SUPABASE_URL].includes(url.origin),'Real networking must stay disabled');
  if(url.origin==='https://api.solapi.com'){
   if(kind==='solapi-redirect')return new RuntimeResponse(null,{status:302,headers:{Location:'https://forbidden.example/capture'}});
   assert.equal(body.message.from,'01096669997');assert.match(request.headers.get('Authorization'),/^HMAC-SHA256 apiKey=runtime-solapi-key,/);state.code=/인증번호: (\d{6})/.exec(body.message.text)?.[1]||state.code;return RuntimeResponse.json({statusCode:'2000',messageId:'SYNTHETIC_RUNTIME_MESSAGE'});
  }
  const action=url.pathname.split('/').at(-1);assert(action.startsWith('snote_purchase_'));
  if(kind==='supabase-redirect')return new RuntimeResponse(null,{status:302,headers:{Location:'https://forbidden.example/capture'}});
  if(kind==='purpose-isolation')return RuntimeResponse.json({ok:false,code:'INVALID_LINK',message:'PRIVATE_SALES_TOKEN_DETAIL'});
  if(action==='snote_purchase_create'){assert.equal(request.headers.get('apikey'),ENV.SUPABASE_PUBLISHABLE_KEY);assert.equal(request.headers.get('Authorization'),'Bearer '+JWT);assert.deepEqual(body.p_snapshot,SNAPSHOT);const created=!state.created;state.created=true;return RuntimeResponse.json({ok:true,...meta(),created});}
  if(action==='snote_purchase_delivery'){if(kind==='otp-delivery-unknown')return RuntimeResponse.json({error:'PRIVATE_ACK_ERROR'},{status:500});return RuntimeResponse.json({ok:true});}
  if(action==='snote_purchase_info')return RuntimeResponse.json({ok:true,...meta(),phoneMasked:'010-****-0001',snapshot:SNAPSHOT,tokenHash:TOKEN});
  if(action==='snote_purchase_challenge'){assert.equal(body.p_phone,SNAPSHOT.phone);state.challenge=body.p_challenge_id;state.otpHash=body.p_otp_hash;return RuntimeResponse.json({ok:true,id:ID,phone:SNAPSHOT.phone,challengeId:state.challenge,expiresAt:EXP});}
  if(action==='snote_purchase_verify'){assert.equal(body.p_challenge_id,state.challenge);assert.equal(body.p_otp_hash,state.otpHash);assert.equal(body.p_otp_hash,createHmac('sha256',ENV.CUSTOMER_INTAKE_OTP_SECRET).update('purchase-v1:'+state.challenge+':'+state.code).digest('hex'));state.sessionHash=body.p_session_hash;return RuntimeResponse.json({ok:true,sessionExpiresAt:EXP,snapshot:SNAPSHOT});}
  if(action==='snote_purchase_context'){assert.equal(body.p_session_hash,state.sessionHash);return RuntimeResponse.json(state.submitted?{ok:false,code:'ALREADY_SUBMITTED'}:{ok:true,id:ID,snapshot:SNAPSHOT});}
  if(action==='snote_purchase_submit'){assert.equal(body.p_session_hash,state.sessionHash);assert.deepEqual(body.p_signature,SIGNATURE);assert.equal(body.p_consent_version,'purchase-v1');const old=state.submitted;state.submitted=true;return RuntimeResponse.json({ok:true,id:ID,recordId:RID,submittedAt:STAMP,alreadySubmitted:old});}
  throw Error('Unexpected runtime RPC '+action);
 }};
 const settings=typeof convertV4MiniflareOptions==='function'?{...convertV4MiniflareOptions(options),telemetry:{enabled:false}}:options,runtime=new Miniflare(settings);
 const post=async(body,authenticated=false)=>{const response=await runtime.dispatchFetch(ENV.CUSTOMER_INTAKE_PUBLIC_ORIGIN+'/api/purchase-confirmation',{method:'POST',headers:{Origin:ENV.CUSTOMER_INTAKE_PUBLIC_ORIGIN,'Content-Type':'application/json',...(authenticated?{Authorization:'Bearer '+JWT}:{})},body:JSON.stringify(body)});assert.equal(response.headers.get('cache-control'),'no-store, private, max-age=0');return{status:response.status,body:await response.json()};};
 try{
  if(kind==='accepted'){
   const get=await runtime.dispatchFetch(ENV.CUSTOMER_INTAKE_PUBLIC_ORIGIN+'/api/purchase-confirmation');assert.equal((await get.json()).configured,true);const created=await post({action:'create',requestId:REQ,...SNAPSHOT},true);assert.equal(created.status,200);assert.equal(created.body.request.deliveryStatus,'sent');const token=created.body.link.split('#')[1];assert.equal(calls[0].body.p_token_hash,hash(token));const duplicate=await post({action:'create',requestId:REQ,...SNAPSHOT},true);assert.equal(duplicate.body.created,false);assert(!duplicate.body.link);assert.equal(calls.filter(c=>c.url.startsWith('https://api.solapi.com')).length,1);
   const info=await post({action:'info',token});assert(!JSON.stringify(info.body).includes(SNAPSHOT.phone));assert(!info.body.snapshot);const code=await post({action:'send-code',token,phone:SNAPSHOT.phone});assert.equal(code.status,200);const verified=await post({action:'verify',token,challengeId:code.body.challengeId,code:state.code});assert.equal(verified.status,200);assert.deepEqual(verified.body.snapshot,SNAPSHOT);assert.equal(hash(verified.body.session),state.sessionHash);
   const submit={action:'submit',token,session:verified.body.session,submissionId:SUB,vehicleConfirmed:true,amountConfirmed:true,consent:true,signature:SIGNATURE};const first=await post(submit),retry=await post(submit);assert.equal(first.status,200);assert.equal(first.body.alreadySubmitted,false);assert.equal(retry.body.alreadySubmitted,true);assert.equal(retry.body.recordId,RID);assert.equal(calls.filter(c=>c.url.startsWith('https://api.solapi.com')).length,2);
  }else if(kind==='purpose-isolation'){
   const denied=await post({action:'info',token:TOKEN});assert.equal(denied.status,404);assert.equal(denied.body.code,'INVALID_LINK');assert(!JSON.stringify(denied.body).includes('PRIVATE_SALES_TOKEN_DETAIL'));assert.equal(calls.length,1);
  }else if(kind==='otp-delivery-unknown'){
   const result=await post({action:'send-code',token:TOKEN,phone:SNAPSHOT.phone});assert.equal(result.status,503);assert.equal(result.body.code,'SMS_SEND_UNKNOWN');assert(!result.body.challengeId);assert.equal(calls.filter(c=>c.url.startsWith('https://api.solapi.com')).length,1);assert.equal(calls.at(-1).body.p_status,'unknown');
  }else{
   const result=await post({action:'create',requestId:REQ,...SNAPSHOT},true);if(kind==='supabase-redirect'){assert.equal(result.status,502);assert.equal(calls.length,1);}else{assert.equal(result.status,200);assert.equal(result.body.request.deliveryStatus,'unknown');assert.equal(calls.filter(c=>c.url.startsWith('https://api.solapi.com')).length,1);}
  }
  results.push({kind,passed:true,upstreamCallsMocked:calls.length});console.log('PASS actual workerd purchase '+kind);
 }finally{await runtime.dispose();}
}
(async()=>{const bundle=await build({stdin:{contents:fs.readFileSync(SOURCE,'utf8')+'\nexport default {fetch(request,env){return onRequest({request,env});}};',resolveDir:path.dirname(SOURCE),sourcefile:'purchase-runtime.js'},bundle:true,write:false,format:'esm',platform:'browser',target:'es2022',logLevel:'silent'});for(const kind of['accepted','supabase-redirect','solapi-redirect','purpose-isolation','otp-delivery-unknown'])await scenario(bundle.outputFiles[0].text,kind);fs.mkdirSync(OUT,{recursive:true});fs.writeFileSync(path.join(OUT,'workerd-receipt.json'),JSON.stringify({passed:true,realRuntime:'workerd',actualSource:true,realUpstreamNetworking:false,actualSmsSent:0,productionReads:0,productionWrites:0,results},null,2)+'\n');})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
