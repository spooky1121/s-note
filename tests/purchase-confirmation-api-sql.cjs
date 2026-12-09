'use strict';
// Actual HTTP handler -> actual PostgreSQL RPCs/RLS/constraints. Only Auth
// transport and SOLAPI acknowledgements are mocked; no operating service calls.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {pathToFileURL}=require('node:url');
const {createPermissionFixture,OWNER,UPLOADER,COMPANY}=require('./vehicle-share-permissions-db.cjs');
const {ACCOUNTANT}=require('./recycle-bin-db.cjs');
const ROOT=path.resolve(__dirname,'..'),OUT=process.env.PURCHASE_API_SQL_OUT||'/workspace/work/purchase-confirmation-v2329/api-sql';
const ORIGIN='https://purchase-e2e.example';
const ENV={SUPABASE_URL:'https://purchase-e2e.supabase.co',SUPABASE_PUBLISHABLE_KEY:'e2e-public',SUPABASE_SERVICE_ROLE_KEY:'e2e-service',CUSTOMER_INTAKE_PUBLIC_ORIGIN:ORIGIN,SOLAPI_API_KEY:'e2e-solapi-key',SOLAPI_API_SECRET:'e2e-solapi-secret',CUSTOMER_INTAKE_OTP_SECRET:'e2e-only-otp-secret-with-more-than-32-characters'};
const SIGNATURE={version:1,strokes:[[[.1,.2],[.4,.8],[.8,.5]]]},SNAPSHOT={customerName:'실제SQL 합성고객',plate:'서울12가3456',amountWon:12345678,phone:'01000000001'},checks=[];
const H=value=>crypto.createHash('sha256').update(String(value)).digest('hex'),uuid=()=>crypto.randomUUID();
const jwt=id=>Buffer.from('{"alg":"none"}').toString('base64url')+'.'+Buffer.from(JSON.stringify({sub:id,role:'authenticated'})).toString('base64url')+'.synthetic';
const TOKENS=new Map([OWNER,UPLOADER,ACCOUNTANT].map(id=>[jwt(id),id]));
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
async function main(){
 const {onRequest}=await import(pathToFileURL(path.join(ROOT,'functions/api/purchase-confirmation.js')).href),sales=await import(pathToFileURL(path.join(ROOT,'functions/api/customer-intake.js')).href),f=await createPermissionFixture(),{db,actor}=f,original=globalThis.fetch,state={calls:[],sms:[],provider:'accepted'};
 const raw=async(sql,args=[])=>{await db.exec('reset role');return db.query(sql,args);};
 const scalar=async(sql,args=[])=>(await db.query(sql,args)).rows[0].value;
 const legacyState=async()=>(await raw("select jsonb_build_object('cars',(select jsonb_agg(to_jsonb(c) order by company_id,owner_id,dataset) from public.zc_datasets c),'customers',(select jsonb_agg(to_jsonb(c) order by company_id,owner_id,car_id) from public.zc_customers c),'intakes',(select jsonb_agg(to_jsonb(c) order by id) from public.snote_customer_intake c),'otp',(select jsonb_agg(to_jsonb(c) order by id) from public.snote_customer_intake_otp_sends c)) value")).rows[0].value;
 const count=async()=>(await raw('select count(*)::int value from snote_purchase_private.records')).rows[0].value;
 const post=async(body,{who=null,handler=onRequest}={})=>{const request=new Request(ORIGIN+'/api/'+(handler===onRequest?'purchase-confirmation':'customer-intake'),{method:'POST',headers:{Origin:ORIGIN,'Content-Type':'application/json',...(who?{Authorization:'Bearer '+jwt(who)}:{})},body:JSON.stringify(body)}),response=await handler({request,env:ENV});return{status:response.status,body:await response.json()};};
 const check=async(name,fn)=>{await fn();checks.push(name);console.log('PASS '+name);};
 try{
  await actor(OWNER);const saleToken='1f'.repeat(32),sale=await scalar('select public.snote_intake_create($1,$2,$3) value',[f.car.id,'01099998888',H(saleToken)]);assert.equal(sale.ok,true);const before=await legacyState();await db.exec('reset role');await db.exec(fs.readFileSync(path.join(ROOT,'supabase/migrations/20261209081719_purchase_confirmation.sql'),'utf8'));
  globalThis.fetch=async(url,options)=>{
   const target=new URL(url),args=JSON.parse(options.body);state.calls.push({url:target.href,args,authorization:options.headers.Authorization,apikey:options.headers.apikey});assert.equal(options.redirect,'manual');
   if(target.origin==='https://api.solapi.com'){
    state.sms.push(args.message);if(state.provider==='unknown')throw Error('SYNTHETIC_PROVIDER_ACK_LOST');return json({statusCode:'2000',messageId:'SYNTHETIC_E2E_MESSAGE'});
   }
   assert.equal(target.origin,ENV.SUPABASE_URL,'All DB HTTP is locally adapted');const name=target.pathname.split('/').at(-1);assert(/^snote_(?:purchase_|intake_view)/.test(name),'Unexpected endpoint '+name);
   const authorization=options.headers.Authorization,server=authorization==='Bearer '+ENV.SUPABASE_SERVICE_ROLE_KEY,who=server?null:TOKENS.get(String(authorization).slice(7));
   if(!server&&!who)return json({code:'UNAUTHORIZED'},401);assert.equal(options.headers.apikey,server?ENV.SUPABASE_SERVICE_ROLE_KEY:ENV.SUPABASE_PUBLISHABLE_KEY);
   await actor(who,server?'service_role':'authenticated');const entries=Object.entries(args);for(const [key]of entries)assert(/^p_[a-z_]+$/.test(key));
   try{return json(await scalar('select public.'+name+'('+entries.map(([key],i)=>'"'+key+'" => $'+(i+1)).join(',')+') value',entries.map(([,v])=>v!==null&&typeof v==='object'?JSON.stringify(v):v)));}
   catch(error){return json({code:error.code||'XX000',message:'Synthetic PostgreSQL failure'},error.code==='42501'?403:500);}
  };
  let created,token,verified,submitted,submissionId;
  const requestId=uuid();
  await check('HTTP create invokes real tenant RPC, normalizes old-region plate and reserves exactly one hashed fragment link',async()=>{
   created=await post({action:'create',requestId,...SNAPSHOT,plate:'서울 12가-3456'},{who:OWNER});assert.equal(created.status,200,JSON.stringify(created.body));assert.equal(created.body.created,true);assert.equal(created.body.request.deliveryStatus,'sent');token=created.body.link.split('#')[1];const row=(await raw('select * from snote_purchase_private.requests where id=$1',[created.body.request.id])).rows[0];assert.equal(row.token_hash,H(token));assert.deepEqual(row.snapshot,SNAPSHOT);assert.equal(row.company_id,COMPANY);assert.equal(row.owner_id,OWNER);assert.equal(state.sms.length,1);for(const value of [SNAPSHOT.customerName,SNAPSHOT.plate,String(SNAPSHOT.amountWon)])assert(!state.sms[0].text.includes(value));
   const duplicate=await post({action:'create',requestId,...SNAPSHOT},{who:OWNER});assert.equal(duplicate.body.created,false);assert(!duplicate.body.link);assert.equal(state.sms.length,1);assert.equal((await post({action:'create',requestId,...SNAPSHOT,amountWon:SNAPSHOT.amountWon+1},{who:OWNER})).status,409);
  });
  await check('real SQL enforces purpose isolation and hides snapshot and phone until the correct phone has received a challenge',async()=>{
   const info=await post({action:'info',token});assert.equal(info.status,200);for(const value of [SNAPSHOT.customerName,SNAPSHOT.plate,String(SNAPSHOT.amountWon),SNAPSHOT.phone])assert(!JSON.stringify(info.body).includes(value));assert.equal((await post({action:'info',token:saleToken})).status,404);assert.equal((await post({action:'info',token},{handler:sales.onRequest})).status,404);
   const sms=state.sms.length;assert.equal((await post({action:'send-code',token,phone:'01099990000'})).status,400);assert.equal(state.sms.length,sms);assert.equal(await count(),0);
  });
  await check('actual HMAC reservation, delivery and OTP consumption yield a hash-only live session and immutable won snapshot',async()=>{
   const sent=await post({action:'send-code',token,phone:SNAPSHOT.phone});assert.equal(sent.status,200,JSON.stringify(sent.body));const code=/인증번호: (\d{6})/.exec(state.sms.at(-1).text)[1],wrong=code==='000000'?'111111':'000000';assert.equal((await post({action:'verify',token,challengeId:sent.body.challengeId,code:wrong})).body.code,'INVALID_CODE');verified=await post({action:'verify',token,challengeId:sent.body.challengeId,code});assert.equal(verified.status,200,JSON.stringify(verified.body));assert.deepEqual(verified.body.snapshot,SNAPSHOT);const row=(await raw('select * from snote_purchase_private.requests where id=$1',[created.body.request.id])).rows[0];assert.equal(row.otp_hash,null);assert.equal(row.session_hash,H(verified.body.session));assert.equal((await post({action:'verify',token,challengeId:sent.body.challengeId,code})).body.code,'INVALID_CODE');assert.equal(await count(),0);
  });
  await check('HTTP confirmation rejects changed price or missing consent and atomically creates a signed purchase customer record',async()=>{
   submissionId=uuid();const body={action:'submit',token,session:verified.body.session,submissionId,vehicleConfirmed:true,amountConfirmed:true,consent:true,signature:SIGNATURE};assert.equal((await post({...body,amountWon:1})).status,400);assert.equal((await post({...body,consent:false})).status,400);assert.equal(await count(),0);submitted=await post(body);assert.equal(submitted.status,200,JSON.stringify(submitted.body));assert.equal(submitted.body.id,created.body.request.id);assert.equal(submitted.body.alreadySubmitted,false);assert.equal(await count(),1);
   const row=(await raw('select * from snote_purchase_private.records where id=$1',[submitted.body.recordId])).rows[0];assert.deepEqual(row.snapshot,SNAPSHOT);assert.deepEqual(row.signature,SIGNATURE);assert.equal(row.consent_version,'purchase-v1');assert.equal(row.session_hash,H(verified.body.session));assert.match(row.snapshot_hash,/^[a-f0-9]{64}$/);
  });
  await check('real completed context closes while exact HTTP submit retries still return the same durable record',async()=>{
   const body={action:'submit',token,session:verified.body.session,submissionId,vehicleConfirmed:true,amountConfirmed:true,consent:true,signature:SIGNATURE};const retry=await post(body);assert.equal(retry.status,200,JSON.stringify(retry.body));assert.equal(retry.body.alreadySubmitted,true);assert.equal(retry.body.recordId,submitted.body.recordId);assert.equal(await count(),1);assert.equal((await post({...body,submissionId:uuid()})).status,409);assert.equal(await count(),1);assert.equal((await post({action:'info',token})).body.status,'completed');
  });
  await check('actual list/read returns authorized signed proof but cannot cross dealer, accountant or anonymous boundaries',async()=>{
   const list=await post({action:'list',status:'completed',cursor:null},{who:OWNER});assert.equal(list.status,200,JSON.stringify(list.body));assert.equal(list.body.records.length,1);assert.equal(list.body.records[0].amountWon,SNAPSHOT.amountWon);const read=await post({action:'read',id:submitted.body.recordId},{who:OWNER});assert.equal(read.status,200,JSON.stringify(read.body));assert.deepEqual(read.body.record.signature,SIGNATURE);assert.equal(read.body.record.proof.purpose,'purchase_confirmation');assert.equal(read.body.record.proof.submissionId,submissionId);assert(!Object.hasOwn(read.body.record,'sessionHash'));assert(!Object.hasOwn(read.body.record,'tokenHash'));
   assert.equal((await post({action:'list',status:'completed',cursor:null},{who:UPLOADER})).body.records.length,0);assert.equal((await post({action:'read',id:submitted.body.recordId},{who:UPLOADER})).status,403);assert.equal((await post({action:'list',status:'completed',cursor:null},{who:ACCOUNTANT})).status,403);assert.equal((await post({action:'read',id:submitted.body.recordId})).status,401);
  });
  await check('provider uncertainty creates a usable copyable link once, stores unknown and never changes a prior signed record',async()=>{
   state.provider='unknown';const sms=state.sms.length,pending=await post({action:'create',requestId:uuid(),...SNAPSHOT,phone:'01000000002'},{who:OWNER});assert.equal(pending.status,200);assert.equal(pending.body.request.deliveryStatus,'unknown');assert(pending.body.link);assert(pending.body.warning);assert.equal(state.sms.length,sms+1);const row=(await raw('select * from snote_purchase_private.requests where id=$1',[pending.body.request.id])).rows[0];assert.equal(row.delivery_status,'unknown');assert.equal(await count(),1);state.provider='accepted';assert.equal((await post({action:'revoke',id:pending.body.request.id},{who:OWNER})).status,200);assert.equal((await post({action:'info',token:pending.body.link.split('#')[1]})).status,410);
  });
  await check('purchase verification, evidence and customer list leave every existing sale customer, car, intake and OTP row unchanged',async()=>{assert.deepEqual(await legacyState(),before);});
  fs.mkdirSync(OUT,{recursive:true});fs.writeFileSync(path.join(OUT,'receipt.json'),JSON.stringify({passed:true,actualApiHandler:true,actualPostgres:true,mockedAuthTransport:true,mockedSms:true,actualSmsSent:0,productionReads:0,productionWrites:0,checks,limitations:['Single PGlite backend validates transactions, RLS and retry semantics; simultaneous independent PostgreSQL connections are not exercised.']},null,2)+'\n');
 }finally{globalThis.fetch=original;await db.close();}
}
main().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
