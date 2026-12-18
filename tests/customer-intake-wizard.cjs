'use strict';
// Isolated wizard regression: actual Pages APIs/UI/AES + local PostgreSQL, synthetic data only.
// Every HTTP request is intercepted. Supabase calls use local SQL; SMS/Kakao SDK are fixtures.
// This verifies one PGlite connection/RLS/transactions, not production configuration or multi-session locks.
// Install dependencies outside the static Pages checkout (Node 22+):
//   npm install --prefix /tmp/snote-wizard-tests --no-save --no-audit --no-fund @electric-sql/pglite@0.5.14 playwright
//   NODE_PATH=/tmp/snote-wizard-tests/node_modules CHROMIUM_PATH=/usr/bin/chromium node tests/customer-intake-wizard.cjs
// Omit CHROMIUM_PATH to use Playwright's installed Chromium (playwright install chromium).
const fs=require('node:fs');const assert=require('node:assert/strict');const {pathToFileURL}=require('node:url');
const crypto=require('node:crypto');const path=require('node:path');const {chromium}=require('playwright');const {PGlite}=require('@electric-sql/pglite');
const {bootstrapCurrent,runFixtureRpc}=require('./customer-identity.browser.cjs');
const ROOT=path.resolve(__dirname,'..'),ORIGIN='https://s-note.example';
const RECEIPT_MIGRATION=fs.readdirSync(ROOT+'/supabase/migrations').filter(name=>name.endsWith('_customer_intake_receipt_details.sql')).sort().at(-1);assert(RECEIPT_MIGRATION);
const ARTIFACTS=process.env.INTAKE_WIZARD_TEST_ARTIFACT_DIR||path.join(require('node:os').tmpdir(),'snote-customer-intake-wizard');fs.mkdirSync(ARTIFACTS,{recursive:true});
const ACTOR='11111111-1111-4111-8111-111111111111',OTHER='22222222-2222-4222-8222-222222222222';
const COMPANY='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',OTHER_COMPANY='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
async function bootstrap({with003=false,with004=true}={}){
 const db=new PGlite();await db.waitReady;
 await db.exec(`create role anon nologin;create role authenticated nologin;create role service_role nologin bypassrls;
 create schema auth;grant usage on schema public,auth to anon,authenticated,service_role;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table public.zc_companies(id uuid primary key,name text not null);
 create table public.zc_members(user_id uuid not null,company_id uuid not null,role text not null,active boolean not null default true,primary key(user_id,company_id));
 create table public.zc_datasets(company_id uuid not null,owner_id uuid not null,dataset text not null,payload jsonb,primary key(company_id,owner_id,dataset));`);
 await db.query('insert into public.zc_companies values($1,$2),($3,$4)',[COMPANY,'검증용 상사',OTHER_COMPANY,'다른 검증용 상사']);
 await db.query('insert into public.zc_members values($1,$2,$3,true),($4,$5,$3,true)',[ACTOR,COMPANY,'dealer',OTHER,OTHER_COMPANY]);
 const cars=Array.from({length:3},(_,i)=>({id:'test-car-'+(i+1),ownerId:'cld_'+ACTOR.replaceAll('-','').slice(0,18),model:'검증용 차량 '+(i+1),plate:'000가'+String(i+1).padStart(4,'0'),year:2026,km:'10,000',color:'흰색',sell:1200,status:'판매중'}));
 await db.query('insert into public.zc_datasets values($1,$2,$3,$4::jsonb)',[COMPANY,ACTOR,'cars',JSON.stringify(cars)]);
 await db.query('insert into public.zc_datasets values($1,$2,$3,$4::jsonb)',[OTHER_COMPANY,OTHER,'cars',JSON.stringify([{...cars[0],ownerId:'cld_'+OTHER.replaceAll('-','').slice(0,18)}])]);
 await db.exec(`alter table public.zc_companies add column rrn_enabled boolean not null default false;
 create table public.zc_customers(company_id uuid not null,owner_id uuid not null,car_id text not null,payload jsonb not null,has_rrn boolean not null default false,updated_by uuid,updated_at timestamptz not null default clock_timestamp(),primary key(company_id,owner_id,car_id));
 alter table public.zc_customers enable row level security;
 grant select,insert,update,delete on public.zc_customers to authenticated;
 create policy own_customer on public.zc_customers to authenticated using(owner_id=auth.uid() and exists(select 1 from public.zc_members m where m.user_id=auth.uid() and m.company_id=zc_customers.company_id and m.active and m.role in('dealer','admin'))) with check(owner_id=auth.uid() and exists(select 1 from public.zc_members m where m.user_id=auth.uid() and m.company_id=zc_customers.company_id and m.active and m.role in('dealer','admin')));
 grant select on public.zc_members to authenticated;`);
 for(const n of ['202611010001_customer_intake.sql',...(with003?['202611010003_customer_intake_rrn.sql']:[]),...(with004?['202611010004_customer_intake_wizard.sql']:[])])await db.exec(fs.readFileSync(ROOT+'/supabase/migrations/'+n,'utf8'));
 return db;
}
async function as(db,role,actor,fn){
 assert(['anon','authenticated','service_role'].includes(role));await db.exec('set role '+role);
 await db.query("select set_config('request.jwt.claim.sub',$1,false)",[actor||'']);
 try{return await fn();}finally{await db.exec('reset role');}
}
const rpcQueues=new WeakMap();
function rpc(db,role,actor,name,args={}){
 assert(/^[a-z_][a-z0-9_]*$/.test(name));const keys=Object.keys(args);assert(keys.every(key=>/^[a-z_][a-z0-9_]*$/.test(key)));
 const previous=rpcQueues.get(db)||Promise.resolve();const task=previous.catch(()=>{}).then(()=>runFixtureRpc(db,role,actor,name,args));rpcQueues.set(db,task);return task;
}


// Synthetic JWTs carry the same actor as getSession; signatures are never sent to a real service.
const tokenFor=id=>Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url')+'.'+Buffer.from(JSON.stringify({sub:id,role:'authenticated',exp:4102444800})).toString('base64url')+'.fixture-signature';
const JWT=tokenFor(ACTOR),OTHER_JWT=tokenFor(OTHER);
const RAW13='0001013000000',FORMATTED13='000101-3000000',RAW10='9876543210';
const serviceKey='test-service-role-key';const messages=[],requests=[],apiResults=[];
const env={SUPABASE_SERVICE_ROLE_KEY:serviceKey,CUSTOMER_INTAKE_PUBLIC_ORIGIN:ORIGIN,SOLAPI_API_KEY:'test-key',SOLAPI_API_SECRET:'test-api-secret',SOLAPI_SENDER:'0212345678',SUPABASE_URL:'https://test-project.supabase.co',SUPABASE_PUBLISHABLE_KEY:'test-public-key',CUSTOMER_INTAKE_OTP_SECRET:'test-identity-key-source-'.repeat(3)};
const counters={writes:[],identity:[],legacy:[],pinned:[],external:[],errors:[],casMisses:0};
let db,api,intakeApi,browser,source,failNextWrite=false,holdWrite=null,holdIdentity=null,holdRead=null;
const originalFetch=global.fetch;
function deferred(){let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};}
function response(data,status=200){return new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}})}
function equality(value){return typeof value==='string'&&value.startsWith('eq.')?value.slice(3):undefined}
function ids(value){if(value?.startsWith('eq.'))return [value.slice(3)];if(value?.startsWith('in.('))return JSON.parse('['+value.slice(4,-1)+']');return null}
function rawInPayload(payload){const copy=structuredClone(payload);delete copy.identityCipher;return [RAW13,FORMATTED13,RAW10,'987-65-43210'].some(value=>JSON.stringify(copy).includes(value))}
async function serverFetch(url,options={}){
 const u=new URL(url);
 if(u.origin==='https://api.solapi.com'){messages.push(JSON.parse(options.body).message);return response({statusCode:'2000',messageId:'TEST_MESSAGE_'+messages.length});}
 assert.equal(u.origin,env.SUPABASE_URL,'Unexpected actual network blocked');
 if(u.pathname.startsWith('/rest/v1/rpc/')){const name=u.pathname.split('/').at(-1),args=JSON.parse(options.body),headers=new Headers(options.headers),isService=headers.get('apikey')===serviceKey,token=headers.get('Authorization'),requestActor=token==='Bearer '+JWT?ACTOR:token==='Bearer '+OTHER_JWT?OTHER:null;if(!isService&&!requestActor)return response({message:'test auth required'},401);try{return response(await rpc(db,isService?'service_role':'authenticated',isService?null:requestActor,name,args));}catch(error){console.log('DB RPC ERROR',name,error.code,error.message);return response({code:error.code||'SQL_ERROR',message:'Local fixture database rejected RPC'},400);}}

 const headers=new Headers(options.headers),token=headers.get('Authorization');const actor=token==='Bearer '+JWT?ACTOR:token==='Bearer '+OTHER_JWT?OTHER:null;
 if(!actor)return response({message:'test auth required'},401);
 assert.equal(headers.get('apikey'),env.SUPABASE_PUBLISHABLE_KEY);
 if(u.pathname==='/auth/v1/user')return response({id:actor,email:'test@example.invalid'});
 const members=(await db.query('select * from public.zc_members where user_id=$1 and active=true',[actor])).rows;
 if(u.pathname==='/rest/v1/zc_members')return response(members.filter(m=>!equality(u.searchParams.get('user_id'))||m.user_id===equality(u.searchParams.get('user_id'))));
 const member=members[0];if(!member)return response([]);
 const company=equality(u.searchParams.get('company_id')),owner=equality(u.searchParams.get('owner_id'));
 if(company!==member.company_id||owner!==actor)return response([]);
 if(u.pathname==='/rest/v1/zc_datasets')return response((await db.query("select payload from public.zc_datasets where company_id=$1 and owner_id=$2 and dataset='cars'",[company,owner])).rows);
 if(u.pathname==='/rest/v1/zc_customers'){
  let rows=(await db.query('select * from public.zc_customers where company_id=$1 and owner_id=$2',[company,owner])).rows;const selected=ids(u.searchParams.get('car_id'));if(selected)rows=rows.filter(row=>selected.includes(row.car_id));
  const select=u.searchParams.get('select');if(select==='car_id')return response(rows.map(r=>({car_id:r.car_id})));if(select==='car_id,identity:payload->identityCipher')return response(rows.map(r=>({car_id:r.car_id,identity:r.payload.identityCipher??null})));
  throw Error('Unexpected identity REST selection: '+select);
 }
 throw Error('Unexpected actual network request blocked: '+u.pathname);
}
async function canonical(body){
 const {table,operation,filters={},value}=body;if(table==='zc_media')return {data:[],error:null};if(table==='zc_companies'&&operation==='select'){const rows=(await db.query('select * from public.zc_companies where id=$1',[filters.id||COMPANY])).rows;return{data:body.single?(rows[0]||null):rows,error:null};}if(table==='zc_datasets'&&operation==='select'){let rows=(await db.query('select * from public.zc_datasets where company_id=$1',[filters.company_id||COMPANY])).rows;for(const key of['owner_id','dataset'])if(filters[key]!==undefined)rows=rows.filter(row=>row[key]===filters[key]);return{data:body.single?(rows[0]||null):rows,error:null};}if(table!=='zc_customers')throw Error('Unexpected UI table '+table);
 if(operation==='select'){
  const rows=(await db.query('select to_jsonb(c) row from public.zc_customers c where company_id=$1 and owner_id=$2',[filters.company_id||COMPANY,filters.owner_id||ACTOR])).rows.map(result=>result.row).filter(row=>filters.car_id===undefined||row.car_id===filters.car_id);
  if(holdRead&&holdRead.match(body)){const held=holdRead;holdRead=null;held.entered();await held.wait;}
  return {data:body.single?(rows[0]||null):rows,error:null};
 }
 throw Error('Customer writes must call the actual save/trash RPC, not REST '+operation);
}
async function uiRpc(body){
 const {name,args={}}=body;
 // The independent bank-account feature has its own SQL gate. This wizard fixture
 // supplies its scoped, successful empty read so blank contracts remain printable.
 if(name==='snote_payment_accounts_read'){assert.equal(args.p_company,COMPANY);return{data:{user_id:ACTOR,company_id:COMPANY,revision:0,accounts:{vehicle:null,transfer:null}},error:null};}
 if(['zc_read_rrn','zc_save_rrn'].includes(name)){counters.legacy.push(name);return{data:null,error:{message:'Legacy identity RPC must not be used'}};}
 let write;if(name==='snote_customer_save'){
  assert.equal(rawInPayload(args.p_payload),false,'Plain manual identity must never enter canonical JSON');
  write={table:'zc_customers',operation:args.p_expected_updated_at===null?'insert':'update',filters:{company_id:args.p_company,owner_id:args.p_owner,car_id:args.p_car_id,updated_at:args.p_expected_updated_at},value:{company_id:args.p_company,owner_id:args.p_owner,car_id:args.p_car_id,payload:args.p_payload,updated_by:ACTOR},acknowledged:false};counters.writes.push(write);
  if(holdWrite&&holdWrite.match(write)){const held=holdWrite;holdWrite=null;held.entered();await held.wait;}
  if(failNextWrite){failNextWrite=false;return{data:null,error:{code:'XX000',message:'검증용 저장 실패'}};}
 }
 try{const data=await runFixtureRpc(db,'authenticated',ACTOR,name,args);if(write){write.acknowledged=true;write.value.updated_at=data.updatedAt;}return{data,error:null};}
 catch(error){if(error.code==='40001')counters.casMisses++;return{data:null,error:{code:error.code||'SQL_ERROR',message:error.message}};}
}
function html(){const startup='void snote201PrimeAccountCache().catch(()=>{});';assert(source.includes(startup),'Current runtime account initialization must remain in this actual-source fixture');return source.replace("const NIL='00000000-0000-0000-0000-000000000000';","window.__identityState=S;\nconst NIL='00000000-0000-0000-0000-000000000000';").replace(startup,'window.__identityReady=snote201PrimeAccountCache();');}
const popupContexts=new WeakSet(),popupMessages=[];
async function routeContext(page){
 const context=page.context();if(!popupContexts.has(context)){popupContexts.add(context);await context.exposeBinding('__wizardFixtureMessage',async({page:owner},detail)=>{popupMessages.push(detail);await owner.evaluate(id=>{const dialog=document.querySelector('#snote-message-dialog');if(dialog?.open&&dialog.dataset.messageId===String(id))dialog.querySelector('[data-message-accept]').click();},detail.id);});await context.addInitScript(()=>window.addEventListener('snote:message-open',event=>{void window.__wizardFixtureMessage(event.detail);}));}
 page.setDefaultTimeout(12000);
 page.on('pageerror',e=>counters.errors.push(e.message));page.on('dialog',dialog=>{counters.errors.push('Unexpected native dialog '+dialog.type());void dialog.dismiss();});
 await page.context().route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());if(u.origin===env.SUPABASE_URL&&u.pathname.startsWith('/rest/v1/rpc/')){
   const headers={'Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Headers':'authorization,apikey,content-type','Access-Control-Allow-Methods':'POST,OPTIONS'};
   if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
   assert.equal(req.method(),'POST');assert.equal(req.headers().authorization,'Bearer '+JWT);assert.equal(req.headers().apikey,env.SUPABASE_PUBLISHABLE_KEY);
   const name=decodeURIComponent(u.pathname.split('/').at(-1)),args=JSON.parse(req.postData());counters.pinned.push(name);
   const result=await uiRpc({name,args});return route.fulfill({status:result.error?400:200,headers,contentType:'application/json',body:JSON.stringify(result.error||result.data)});
  }if(u.origin==='https://t1.kakaocdn.net'&&u.pathname==='/mapjsapi/bundle/postcode/prod/postcode.v2.js')return route.fulfill({contentType:'text/javascript',body:mockSdk});if(u.origin!==ORIGIN){counters.external.push(u.origin);return route.abort()}
  if(u.pathname==='/api/customer-identity'){
   const body=JSON.parse(req.postData());counters.identity.push(structuredClone(body));
   if(holdIdentity&&holdIdentity.match(body)){const held=holdIdentity;holdIdentity=null;held.entered();await held.wait;}
   const result=await api.onRequestPost({request:new Request(req.url(),{method:'POST',headers:req.headers(),body:req.postData()}),env});return route.fulfill({status:result.status,headers:Object.fromEntries(result.headers),body:await result.text()});
  }
  if(u.pathname==='/api/customer-intake'){const body=JSON.parse(req.postData());requests.push(body);const {inspectAPIRequest}=await import(pathToFileURL(ROOT+'/functions/_shared/api-security.js').href);
   const request=new Request(req.url(),{method:'POST',headers:{...req.headers(),'Content-Length':String(Buffer.byteLength(req.postData()))},body:req.postData()});
   const result=inspectAPIRequest(request).response||await intakeApi.onRequestPost({request,env});const text=await result.text();apiResults.push({action:body.action,status:result.status,result:JSON.parse(text)});return route.fulfill({status:result.status,headers:Object.fromEntries(result.headers),body:text});}
  if(u.pathname==='/customer.html'||u.pathname==='/address-search.html')return route.fulfill({contentType:'text/html; charset=utf-8',body:fs.readFileSync(ROOT+u.pathname,'utf8'),headers:headersFor(u.pathname==='/customer.html'?'/customer*':'/address-search*')});
  if(u.pathname==='/__fixture/canonical')return route.fulfill({contentType:'application/json',body:JSON.stringify(await canonical(JSON.parse(req.postData())))});
  if(u.pathname==='/__fixture/rpc')return route.fulfill({contentType:'application/json',body:JSON.stringify(await uiRpc(JSON.parse(req.postData())))});
  if(u.pathname==='/')return route.fulfill({contentType:'text/html; charset=utf-8',body:html()});
  if(u.pathname.startsWith('/assets/')||/^\/snote-app-(?:core|cloud)\.js$/.test(u.pathname))return route.fulfill({path:ROOT+u.pathname});
  return route.abort();
 });
}
async function boot(page,carId='test-car-1'){
 await page.goto(ORIGIN,{waitUntil:'networkidle'});await page.waitForFunction(()=>!!window.__identityReady);await page.evaluate(()=>window.__identityReady);
 const cars=(await db.query("select payload from public.zc_datasets where owner_id=$1 and dataset='cars'",[ACTOR])).rows[0].payload;
 await page.evaluate(async({actor,company,jwt,cars:all,carId,supabaseUrl,publishable})=>{
  const alias='cld_'+actor.replace(/-/g,'').slice(0,18);await enterWorkspace({username:alias,name:'검증용 딜러',role:'dealer',company:'검증용 상사',employeeNo:'TEST',union:''});
  const S=window.__identityState;S.user={id:actor};S.company={id:company,name:'검증용 상사',rrn_enabled:false};S.members=[{user_id:actor,company_id:company,display_name:'검증용 딜러',role:'dealer',active:true}];
  const send=async(path,body)=>{const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return r.json()};
  S.client={supabaseUrl,supabaseKey:publishable,auth:{getSession:async()=>({data:{session:{access_token:jwt,user:{id:actor}}},error:null}),getUser:async token=>token===jwt?{data:{user:{id:actor}},error:null}:{data:{user:null},error:{message:'Synthetic Auth token mismatch'}}},rpc:async(name,args)=>send('/__fixture/rpc',{name,args}),from(table){
   const query={table,operation:'select',filters:{},single:false,value:null};const chain={
    select(){return chain},eq(key,value){query.filters[key]=value;return chain},is(key,value){query.filters[key]=value;return chain},order(){return chain},limit(){return chain},maybeSingle(){query.single=true;return chain},single(){query.single=true;return chain},
    update(value){query.operation='update';query.value=value;return chain},insert(value){query.operation='insert';query.value=value;return chain},upsert(value){query.operation='upsert';query.value=value;return chain},delete(){query.operation='delete';return chain},
    then(resolve,reject){return send('/__fixture/canonical',query).then(resolve,reject)}
   };return chain;
  }};S.revisions.set('cars:'+actor,1);S.revisions.set('covers:'+actor,1);S.ready=true;document.getElementById('zc-cloud-gate').hidden=true;cars=all;openVehicle(carId);await openSaleProgress();
 },{actor:ACTOR,company:COMPANY,jwt:JWT,cars,carId,supabaseUrl:env.SUPABASE_URL,publishable:env.SUPABASE_PUBLISHABLE_KEY});
}
async function fill(page,value,name='수동 검증 고객'){
 await page.locator('#zc72-name').fill(name);await page.locator('#zc72-phone').fill('01012345678');await page.locator('#zc72-address').fill('서울시 테스트로 1');await page.locator('#zc73-address-detail').fill('101호');await page.locator('#zc72-rrn').fill(value);await page.locator('#zc72-rrn').dispatchEvent('change');
}
async function saved(carId='test-car-1'){return (await db.query('select * from public.zc_customers where company_id=$1 and owner_id=$2 and car_id=$3',[COMPANY,ACTOR,carId])).rows[0]}
async function apiCall(body,jwt=JWT){const result=await api.onRequestPost({request:new Request(ORIGIN+'/api/customer-identity',{method:'POST',headers:{Origin:ORIGIN,'Content-Type':'application/json',Authorization:'Bearer '+jwt},body:JSON.stringify(body)}),env});return {status:result.status,...await result.json()}}
async function initialize(){
 db=await bootstrapCurrent();await db.exec(fs.readFileSync(ROOT+'/supabase/migrations/'+RECEIPT_MIGRATION,'utf8'));await db.exec(fs.readFileSync(ROOT+'/supabase/migrations/20261216103027_sales_intake_id_images.sql','utf8'));
 const documents=fs.readdirSync(ROOT+'/supabase/migrations').find(file=>file.endsWith('_sales_intake_business_document.sql'));
 await db.exec(fs.readFileSync(ROOT+'/supabase/migrations/'+documents,'utf8'));
 const conditionalDocuments=fs.readdirSync(ROOT+'/supabase/migrations').find(file=>file.endsWith('_sales_intake_conditional_documents.sql'));
 await db.exec(fs.readFileSync(ROOT+'/supabase/migrations/'+conditionalDocuments,'utf8'));
 api=await import(pathToFileURL(ROOT+'/functions/api/customer-identity.js').href);intakeApi=await import(pathToFileURL(ROOT+'/functions/api/customer-intake.js').href);source=require('./source-page.cjs').readSourcePage(ROOT+'/index.html');global.fetch=serverFetch;
}

const headersFor=prefix=>Object.fromEntries(fs.readFileSync(ROOT+'/_headers','utf8').split(/\r?\n\s*\r?\n/).find(block=>block.startsWith(prefix+'\n')).split(/\r?\n/).slice(1).filter(line=>/^\s+/.test(line)).map(line=>{const split=line.indexOf(':');return [line.slice(0,split).trim(),line.slice(split+1).trim()]}));
const mockSdk="window.daum={Postcode:function(options){this.embed=function(root,settings){if(window.top!==window||location.protocol!=='https:'||window.opener!==null)throw Error('Invalid SDK execution context');const button=document.createElement('button');button.id='sdk-test-select-address';button.textContent='테스트 주소 선택';button.onclick=function(){options.oncomplete({userSelectedType:'R',roadAddress:'서울시 강남구 테스트로 1',zonecode:'12345'})};root.appendChild(button)}}};";
async function requestIntake(body,{jwt=null}={}){const r=await intakeApi.onRequestPost({request:new Request(ORIGIN+'/api/customer-intake',{method:'POST',headers:{Origin:ORIGIN,'Content-Type':'application/json',...(body.photos?{'X-Snote-Photos':'1'}:{}),...(jwt?{Authorization:'Bearer '+jwt}:{})},body:JSON.stringify(body)}),env});return {status:r.status,...await r.json()};}

const H=value=>crypto.createHash('sha256').update(String(value)).digest('hex');let serial=0;
const SIGNATURE={version:1,strokes:[[[.1,.2],[.7,.8]]]};const CIPHER='smi1.'+'1'.repeat(24)+'.'+'a'.repeat(58);
const CUSTOMER={name:'검증용 고객',addressBase:'서울시 테스트로 1',addressDetail:'101호',mailingBase:'',mailingDetail:'',sameAddress:false,refundBank:'',refundAccount:'',refundHolder:'',refundConsent:false,phone:'01012345678'};
async function create(db,{carId='test-car-1',phone='01012345678',actor=ACTOR}={}){const hash=H('wizard-link-'+(++serial)),r=await rpc(db,'authenticated',actor,'snote_intake_create',{p_car_id:carId,p_phone:phone,p_token_hash:hash});if(!r.ok)throw Error('create '+JSON.stringify(r));return {...r,hash,phone};}
async function verified(db,opts){const link=await create(db,opts),challenge=crypto.randomUUID(),otp=H('otp-'+(++serial)),session=H('session-'+(++serial));for(const [name,args]of [['snote_intake_challenge_v3',{p_token_hash:link.hash,p_challenge_id:challenge,p_otp_hash:otp,p_phone:link.phone}],['snote_intake_delivery',{p_id:link.id,p_kind:'otp',p_challenge_id:challenge,p_status:'sent'}],['snote_intake_verify',{p_token_hash:link.hash,p_challenge_id:challenge,p_otp_hash:otp,p_session_hash:session}]]){const r=await rpc(db,'service_role',null,name,args);if(!r.ok)throw Error(name+' '+JSON.stringify(r));}return {...link,session,challenge,otp};}
const submit=(db,link,{customer=CUSTOMER,cipher=CIPHER,signature=SIGNATURE,consentVersion='2026-11-01'}={})=>rpc(db,'service_role',null,'snote_intake_submit_v3',{p_token_hash:link.hash,p_session_hash:link.session,p_customer:customer,p_consent_version:consentVersion,p_identity_cipher:cipher,p_signature:signature});
const row=async(db,link)=>(await db.query('select * from public.snote_customer_intake where id=$1',[link.id])).rows[0];
const canonicalRecord=async(db,carId='test-car-1')=>(await db.query('select * from public.zc_customers where company_id=$1 and owner_id=$2 and car_id=$3',[COMPANY,ACTOR,carId])).rows[0];

let passed=0;
const call=(db,name,args,role='service_role',actor=null)=>rpc(db,role,actor,name,args);
async function test(db,name,fn){await db.exec('truncate public.snote_customer_intake cascade;truncate public.zc_customers;');await db.exec("update public.zc_members set role='dealer',active=true;update public.zc_companies set rrn_enabled=false;");try{await fn();passed++;console.log('PASS',name);}catch(error){console.error('FAIL',name,error.code||'',error.message);throw error;}}
async function runSql(with003){const db=await bootstrap({with003});try{
 await db.exec(fs.readFileSync(ROOT+'/supabase/migrations/202611010004_customer_intake_wizard.sql','utf8'));console.log('PASS 0004 applies/repeats with003='+with003);
 await test(db,'exact ACL / tables stay private',async()=>{
  const funcs=[['snote_intake_view_v3','text','service_role'],['snote_intake_challenge_v3','text,uuid,text,text','service_role'],['snote_intake_submit_context_v3','text,text','service_role'],['snote_intake_submit_v3','text,text,jsonb,text,text,jsonb','service_role'],['snote_intake_details_v3','uuid','authenticated']];
  for(const[name,sig,allowed]of funcs)for(const role of ['anon','authenticated','service_role'])assert.equal((await db.query('select has_function_privilege($1,$2,$3) allowed',[role,`public.${name}(${sig})`,'EXECUTE'])).rows[0].allowed,role===allowed,role+' '+name);
  for(const role of ['anon','authenticated','service_role'])await assert.rejects(()=>as(db,role,ACTOR,()=>db.query('select submission_payload from public.snote_customer_intake')),e=>e.code==='42501');
 });
 await test(db,'view v3 is enabled despite company flag false; mismatched OTP phone is inert',async()=>{
  const link=await create(db);const info=await call(db,'snote_intake_view_v3',{p_token_hash:link.hash});assert.equal(info.ok,true);assert.equal(info.rrnEnabled,true);assert.equal(info.flowVersion,'wizard-v1');assert(!JSON.stringify(info).includes(COMPANY));
  const before=await row(db,link);const r=await call(db,'snote_intake_challenge_v3',{p_token_hash:link.hash,p_challenge_id:crypto.randomUUID(),p_otp_hash:H('badphone'),p_phone:'01099998888'});assert.equal(r.ok,false);const after=await row(db,link);assert.equal(after.otp_send_count,before.otp_send_count);assert.equal(after.session_hash,before.session_hash);assert.equal(after.challenge_id,before.challenge_id);
 });
 await test(db,'verified context binds identifiers and full phone; OTP is consumed',async()=>{
  const link=await verified(db);const ctx=await call(db,'snote_intake_submit_context_v3',{p_token_hash:link.hash,p_session_hash:link.session});assert.equal(ctx.ok,true);assert.equal(ctx.companyId,COMPANY);assert.equal(ctx.ownerId,ACTOR);assert.equal(String(ctx.carId),'test-car-1');assert.equal(ctx.phone,link.phone);
  assert.equal((await call(db,'snote_intake_submit_context_v3',{p_token_hash:link.hash,p_session_hash:H('other')})).code,'SESSION_EXPIRED');assert.equal((await call(db,'snote_intake_verify',{p_token_hash:link.hash,p_challenge_id:link.challenge,p_otp_hash:link.otp,p_session_hash:H('replay')})).ok,false);
 });
 await test(db,'all fields + signature + smi1 canonical insert atomically; original source and server timestamp',async()=>{
  const link=await verified(db),result=await submit(db,link);assert.equal(result.ok,true);assert.equal(result.canonicalApplied,true);const r=await row(db,link),c=await canonicalRecord(db);assert(c);assert.equal(r.submission_payload.identityCipher,CIPHER);assert.deepEqual(r.submission_payload.signature,SIGNATURE);assert.equal(r.submission_payload.flowVersion,'wizard-v1');assert.equal(r.submission_payload.canonicalApplied,true);assert.equal(r.submission_payload.phone,link.phone);assert.equal(c.payload.identityCipher,CIPHER);assert.deepEqual(c.payload.customerSignature,SIGNATURE);assert.equal(c.payload.customerSignatureSignedAt,r.submission_payload.signedAt);assert.equal(c.payload.intakeSource.requestId,link.id);assert.equal(c.payload.intakeSource.submittedAt,result.submittedAt);assert.equal(c.payload.ownerId,'cld_'+ACTOR.replaceAll('-','').slice(0,18));assert.equal(c.payload.carId,'test-car-1');assert.equal(c.payload.address,'서울시 테스트로 1 101호');assert.equal(c.payload.mailing,'');assert.equal(c.payload.phone,link.phone);
  const listing=await call(db,'snote_intake_list',{p_car_id:'test-car-1'},'authenticated',ACTOR);assert(Array.isArray(listing));const item=listing.find(i=>i.id===link.id);assert.equal(item.hasRrn,true);assert.equal(item.hasSignature,true);assert.equal(item.canonicalApplied,true);
 });
 await test(db,'signature malformed/empty/small/size/range cases never partially commit',async()=>{
  const link=await verified(db),invalid=[null,{}, {...SIGNATURE,extra:true},{version:2,strokes:SIGNATURE.strokes},{version:'oops',strokes:SIGNATURE.strokes},{version:1,strokes:[]},{version:1,strokes:[[[.1,.2]]]},{version:1,strokes:[[[.1,.2],[.1,.2]]]},{version:1,strokes:[[[.1,.2],[.101,.201]]]},{version:1,strokes:[[[0,0],[1.01,1]]]},{version:1,strokes:[[['0',0],[1,1]]]},{version:1,strokes:[[[0,0,1],[1,1]]]},{version:1,strokes:Array.from({length:25},()=>[[0,0],[1,1]])},{version:1,strokes:[Array.from({length:257},(_,i)=>[i/256,i/256])]},{version:1,strokes:Array.from({length:5},()=>Array.from({length:241},(_,i)=>[i/240,i/240]))}];
  for(const signature of invalid){const r=await submit(db,link,{signature});assert.equal(r.code,'VALIDATION_ERROR',JSON.stringify(signature).slice(0,90));assert.equal((await row(db,link)).submitted_at,null);assert.equal(await canonicalRecord(db),undefined);}
  assert.equal((await submit(db,link)).ok,true);
 });
 await test(db,'phone/cipher/customer-key/consent validation precedes old submit',async()=>{
  const link=await verified(db);for(const overrides of [{customer:{...CUSTOMER,phone:'01099998888'}},{customer:{...CUSTOMER,phone:null}},{customer:{...CUSTOMER,rrn:'0001013000000'}},{cipher:null},{cipher:'0001013000000'},{cipher:'smi1.'+'a'.repeat(24)+'.'+'a'.repeat(52)},{consentVersion:'wrong'}]){const r=await submit(db,link,overrides);assert.equal(r.ok,false);assert.equal((await row(db,link)).submitted_at,null);assert.equal(await canonicalRecord(db),undefined);}
 });
 await test(db,'same-session retry immutable; wrong/expired session cannot retry or read context',async()=>{
  const link=await verified(db);await submit(db,link);const first=await row(db,link),c=await canonicalRecord(db);const retry=await submit(db,link,{customer:{...CUSTOMER,name:'변경된 재시도'},signature:{version:1,strokes:[[[0,0],[1,1]]]},cipher:'smi1.'+'2'.repeat(24)+'.'+'b'.repeat(58)});assert.equal(retry.ok,true);assert.equal(retry.alreadySubmitted,true);assert.deepEqual((await row(db,link)).submission_payload,first.submission_payload);assert.deepEqual((await canonicalRecord(db)).payload,c.payload);
  assert.equal((await submit(db,{...link,session:H('wrong')})).code,'SESSION_EXPIRED');await db.query("update public.snote_customer_intake set session_expires_at=clock_timestamp()-interval '1 second' where id=$1",[link.id]);assert.equal((await submit(db,link)).code,'SESSION_EXPIRED');assert.equal((await call(db,'snote_intake_submit_context_v3',{p_token_hash:link.hash,p_session_hash:link.session})).code,'SESSION_EXPIRED');
 });
 await test(db,'legacy submission cannot be accepted as signed wizard retry',async()=>{
  const link=await verified(db),customer={...CUSTOMER};delete customer.phone;
  assert.equal((await call(db,'snote_intake_submit',{p_token_hash:link.hash,p_session_hash:link.session,p_customer:customer,p_consent_version:'2026-11-01'})).ok,true);
  const first=(await row(db,link)).submission_payload;assert.equal((await submit(db,link)).code,'ALREADY_SUBMITTED');assert.deepEqual((await row(db,link)).submission_payload,first);assert.equal(await canonicalRecord(db),undefined);
 });
 await test(db,'existing canonical customer is never overwritten; intake remains durable and retry cannot recreate deleted canonical',async()=>{
  await db.query('insert into public.zc_customers(company_id,owner_id,car_id,payload) values($1,$2,$3,$4::jsonb)',[COMPANY,ACTOR,'test-car-1',JSON.stringify({name:'딜러 기존 편집',identityCipher:'old-value',customerSignature:{old:true}})]);const link=await verified(db),result=await submit(db,link);assert.equal(result.ok,true);assert.equal(result.canonicalApplied,false);assert.deepEqual((await canonicalRecord(db)).payload,{name:'딜러 기존 편집',identityCipher:'old-value',customerSignature:{old:true}});assert.equal((await row(db,link)).submission_payload.name,CUSTOMER.name);await db.exec('delete from public.zc_customers');const retry=await submit(db,link);assert.equal(retry.alreadySubmitted,true);assert.equal(await canonicalRecord(db),undefined);
 });
 await test(db,'signature repair rejects wrong customer/phone/revocation and preserves signed records',async()=>{
  const link=await verified(db);await submit(db,link);const repair=fs.readFileSync(ROOT+'/docs/repair-customer-intake-signature.sql','utf8');const original=(await canonicalRecord(db)).payload;
  assert.equal((await db.query(repair)).rows[0].repaired_customers,0);
  const unsigned={...original};delete unsigned.customerSignature;delete unsigned.customerSignatureSignedAt;delete unsigned.intakeSource;
  for(const changed of [{...unsigned,name:'다른 고객'},{...unsigned,phone:'01099998888'},{...unsigned,intakeSource:{requestId:'00000000-0000-4000-8000-000000000000'}}]){await db.query('update public.zc_customers set payload=$1',[changed]);assert.equal((await db.query(repair)).rows[0].repaired_customers,0);}
  await db.query('update public.zc_customers set payload=$1',[unsigned]);await db.query('update public.snote_customer_intake set revoked_at=clock_timestamp() where id=$1',[link.id]);assert.equal((await db.query(repair)).rows[0].repaired_customers,0);
 });
 await test(db,'canonical insert database error rolls back intake and can retry same verified session',async()=>{
  await db.exec("create function public.wizard_test_fail() returns trigger language plpgsql as $$begin raise exception 'synthetic canonical error';end$$;create trigger wizard_test_failure before insert on public.zc_customers for each row execute function public.wizard_test_fail();");const link=await verified(db);try{await assert.rejects(()=>submit(db,link));assert.equal((await row(db,link)).submitted_at,null);assert.equal((await row(db,link)).submission_payload,null);assert.equal(await canonicalRecord(db),undefined);}finally{await db.exec('drop trigger wizard_test_failure on public.zc_customers;drop function public.wizard_test_fail();');}assert.equal((await submit(db,link)).ok,true);
 });
 await test(db,'numeric canonical car id retains number type',async()=>{
  const cars=(await db.query("select payload from public.zc_datasets where owner_id=$1 and dataset='cars'",[ACTOR])).rows[0].payload;cars.push({...cars[0],id:215});await db.query("update public.zc_datasets set payload=$1::jsonb where owner_id=$2 and dataset='cars'",[JSON.stringify(cars),ACTOR]);const link=await verified(db,{carId:'215'});assert.equal((await submit(db,link)).ok,true);assert.equal((await canonicalRecord(db,'215')).payload.carId,215);
 });
 await test(db,'details access denies other owner/inactive/revoked/retention; sold own car remains readable',async()=>{
  const link=await verified(db);await submit(db,link);const access=actor=>call(db,'snote_intake_details_v3',{p_id:link.id},'authenticated',actor);const good=await access(ACTOR);assert.equal(good.ok,true);assert.equal(good.identityCipher,CIPHER);assert.equal((await access(OTHER)).ok,false);
  await db.query('update public.zc_members set active=false where user_id=$1',[ACTOR]);assert.equal((await access(ACTOR)).ok,false);await db.query('update public.zc_members set active=true where user_id=$1',[ACTOR]);
  const cars=(await db.query("select payload from public.zc_datasets where owner_id=$1 and dataset='cars'",[ACTOR])).rows[0].payload;cars.find(c=>c.id==='test-car-1').status='판매완료';await db.query("update public.zc_datasets set payload=$1::jsonb where owner_id=$2 and dataset='cars'",[JSON.stringify(cars),ACTOR]);assert.equal((await access(ACTOR)).ok,true);cars.find(c=>c.id==='test-car-1').status='판매중';await db.query("update public.zc_datasets set payload=$1::jsonb where owner_id=$2 and dataset='cars'",[JSON.stringify(cars),ACTOR]);
  await db.query('update public.snote_customer_intake set revoked_at=clock_timestamp() where id=$1',[link.id]);assert.equal((await access(ACTOR)).ok,false);await db.query("update public.snote_customer_intake set revoked_at=null,submitted_at=clock_timestamp()-interval '31 days' where id=$1",[link.id]);assert.equal((await access(ACTOR)).ok,false);
 });
 }finally{await db.close();}}

const stage=(page,name)=>page.locator('[data-wizard-step="'+name+'"]');
async function unsubmitted(){const rows=(await db.query('select submitted_at,submission_payload from public.snote_customer_intake order by created_at desc limit 1')).rows;assert.equal(rows[0].submitted_at,null);assert.equal(rows[0].submission_payload,null);}
async function draw(page,variant=0){await page.locator('#signature-canvas').scrollIntoViewIfNeeded();const box=await page.locator('#signature-canvas').boundingBox();assert(box);const ys=variant===1?[.75,.2,.65]:variant===2?[.4,.8,.15]:[.25,.7,.3];await page.mouse.move(box.x+box.width*.15,box.y+box.height*ys[0]);await page.mouse.down();await page.mouse.move(box.x+box.width*.5,box.y+box.height*ys[1],{steps:10});await page.mouse.move(box.x+box.width*.85,box.y+box.height*ys[2],{steps:10});await page.mouse.up();}
async function mobile(page,link,{name='모바일 단계 고객',refund=true,popup=true,wrongPhone=true,signatureVariant=0,receipt=null}={}){
 await routeContext(page);await page.goto(link,{waitUntil:'networkidle'});await page.locator('#stage-car').waitFor({state:'visible'});assert.equal(new URL(page.url()).hash,'');await page.locator('#vehicle-confirmed').check();await page.locator('#vehicle-next').click();await stage(page,'name').waitFor({state:'visible'});
 await page.locator('#customer-name').fill(name);await stage(page,'rrn').waitFor({state:'visible'});await unsubmitted();assert.equal(await page.locator('#rrn-section').isVisible(),true);await page.locator('#rrn-front').fill('000101');await page.locator('#rrn-back').fill('3000000');await page.locator('#wizard-prev').click();await page.locator('#vehicle-next').click();assert.equal(await page.locator('#customer-name').inputValue(),name);assert.equal(await page.locator('#rrn-front').inputValue(),'000101');await stage(page,'address').waitFor({state:'visible'});await unsubmitted();
 if(popup){const opened=page.waitForEvent('popup');await page.locator('[data-address-search="residence"]').click();const helper=await opened;await helper.locator('#sdk-test-select-address').waitFor();assert.equal(await helper.evaluate(()=>window.opener===null),true);const closed=helper.waitForEvent('close');await helper.locator('#sdk-test-select-address').click();await closed;await page.waitForFunction(()=>document.getElementById('address-base').value==='서울시 강남구 테스트로 1');}
 else await page.locator('#address-base').fill('서울시 강남구 테스트로 1');
 await page.locator('#address-detail').fill('301호');await page.locator('#same-address').uncheck();await page.locator('#mailing-base').fill('부산시 등기로 2');await page.locator('#mailing-detail').fill('202호');await stage(page,'phone').waitFor({state:'visible'});await unsubmitted();
 if(wrongPhone){const before=messages.length;await page.locator('#customer-phone').fill('01099998888');await page.locator('#request-code').click();await page.locator('#status-message[data-tone="error"]').waitFor({state:'attached'});assert.equal(messages.length,before);}
 await page.locator('#customer-phone').fill('01012345678');await page.locator('#request-code').click();await page.locator('#verification-code').waitFor({state:'visible'});const otp=/인증번호: (\d{6})/.exec(messages.at(-1).text)[1];await page.locator('#verification-code').fill(otp==='000000'?'111111':'000000');await page.locator('#verify-button').click();await page.locator('#status-message[data-tone="error"]').waitFor({state:'attached'});await page.locator('#verification-code').fill(otp);await page.locator('#verify-button').click();await page.locator('#verified-note').waitFor({state:'visible'});await stage(page,'refund').waitFor({state:'visible'});await unsubmitted();
 assert.equal(await page.locator('input[name=receipt-children][value=none]').isChecked(),true);assert.equal(await page.locator('input[name=receipt-business][value=cash]').isChecked(),true);
 if(receipt){await page.locator('input[name=receipt-children][value='+receipt.children+']').check();await page.locator('input[name=receipt-business][value='+receipt.business+']').check();}
 if(refund){await page.locator('#refund-bank').fill('신한은행');await page.locator('#refund-account').fill('1234567890123');await page.locator('#refund-holder').fill(name);}
 const images=!!receipt;
 const withBusiness=receipt?.business==='invoice';
 const slots=withBusiness?['owner','joint','business']:['owner','joint'];
 if(images){
   await page.locator('#joint-ownership').check();
   for(const slot of slots){
     const fixture=await page.evaluate(slot=>{const c=document.createElement('canvas');c.width=640;c.height=420;const ctx=c.getContext('2d');ctx.fillStyle=slot==='owner'?'navy':'green';ctx.fillRect(0,0,640,420);
       if(slot==='owner'){
         const data=ctx.getImageData(0,0,c.width,c.height);
         for(let i=0;i<data.data.length;i+=4)data.data[i]=(i*17+Math.floor(i/43)*29)%256;
         ctx.putImageData(data,0,0);
       }
       return c.toDataURL('image/png').split(',')[1]},slot);
     await page.locator('#photo-'+slot).setInputFiles({name:'fixture.png',mimeType:'image/png',buffer:Buffer.from(fixture,'base64')});
     await page.locator('[data-photo-slot='+slot+'] img').waitFor({state:'visible'});
   }
 }
 await page.locator('#wizard-next').click();await stage(page,'consent').waitFor({state:'visible'});await unsubmitted();await page.locator('#required-consent').check();if(refund)await page.locator('#refund-consent').check();
 assert.equal(await page.locator('.sale-clause').count(),11);
 const master=page.locator('#receipt-privacy-consent');
 assert.equal(await master.isChecked(),false);
 assert.equal(await master.evaluate(el=>el.indeterminate),true);
 if(receipt){
   assert.equal(await page.locator('[data-receipt-consent]:checked').count(),0);
   await master.check();
   assert.equal(await page.locator('[data-receipt-consent]:checked').count(),receipt.business==='invoice'?2:3);
   assert.equal(await page.locator('#required-consent').isChecked(),true);
   assert.equal(await page.locator('#refund-consent').isChecked(),refund);
   assert.equal(await page.locator('#joint-permission').isChecked(),images);
   await master.uncheck();
   assert.equal(await page.locator('[data-receipt-consent]:checked').count(),0);
   assert.equal(await page.locator('#required-consent').isChecked(),false);
   await master.check();
   await page.locator('#receipt-delegation-confirmed').uncheck();
   assert.equal(await master.isChecked(),false);assert.equal(await master.evaluate(el=>el.indeterminate),true);
   await master.check();
   await page.screenshot({path:path.join(ARTIFACTS,'receipt-mobile-consent.png')});
 } else await page.locator('#contract-reviewed').check();
 const beforeSubmit=requests.filter(r=>r.action==='submit').length;await draw(page,signatureVariant);await page.locator('#signature-clear').click();await page.locator('#submit-customer').click();assert.equal(requests.filter(r=>r.action==='submit').length,beforeSubmit);await draw(page,signatureVariant);await page.locator('#submit-customer').click();await page.locator('#stage-success').waitFor({state:'visible'});assert.equal(requests.filter(r=>r.action==='submit').length,beforeSubmit+1);assert.deepEqual(await page.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0]);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
 const submit=requests.filter(r=>r.action==='submit').at(-1);assert.equal(submit.flowVersion,'wizard-v1');assert.equal(submit.jointOwnership,images);assert.equal(submit.customer.phone,'01012345678');assert.equal(submit.rrn,RAW13);assert.equal(submit.signature.version,1);assert(submit.signature.strokes[0].length>=2);assert.deepEqual(submit.customer.receiptDetails,{children:receipt?.children??'none',business:receipt?.business??'cash',privacyConsent:true,insuranceConfirmed:!!receipt,delegationConfirmed:!!receipt,cashConfirmed:!!receipt&&receipt.business!=='invoice',consentVersion:'receipt-v1'});if(images) {
   assert.equal(submit.photoNotice,(withBusiness?'sales-docs-v2':'id-photo-v1')+':joint-permission');
   assert.ok(Buffer.byteLength(JSON.stringify(submit))>65536);
   const savedImages=(await db.query('select intake_id from snote_intake_private.id_images order by accepted_at desc limit $1',[slots.length])).rows;
   assert.equal(savedImages.length,slots.length);
   for(const slot of ['list',...slots]){
     const result=await intakeApi.onRequestPost({request:new Request(ORIGIN+'/api/customer-intake',{method:'POST',headers:{Origin:ORIGIN,'Content-Type':'application/json',Authorization:'Bearer '+JWT},body:JSON.stringify({action:'read-photo',id:savedImages[0].intake_id,slot})}),env});
     const json=await result.json();assert.equal(result.status,200);
     if(slot==='list')assert.deepEqual(json.slots,slots);else assert.ok(json.jpeg===submit.photos[slot]);
   }
 }
 return submit;
}
async function twoSubmissionSignatures(dealer){
 const carId='test-car-3',panel=dealer.locator('#snote-intake-panel');
 await dealer.evaluate(async carId=>{await closeContractPreview({discard:true});await zc76CloseReceipt({discard:true});closeSaleProgress();openVehicle(carId);await openSaleProgress();},carId);
 // All three links are submitted through the actual mobile wizard/API, never by editing canonical JSON.
 async function send(name,signatureVariant){
  const count=(await db.query('select count(*)::int n from public.snote_customer_intake where car_id=$1',[carId])).rows[0].n;
  await panel.locator('#snote-intake-phone').fill('01012345678');await panel.getByRole('button',{name:'입력 링크 문자 보내기',exact:true}).click();await panel.locator('.snote-intake-message.is-success').waitFor({state:'attached'});
  const link=/https:\/\/s-note\.example\/customer\.html#[a-f0-9]{64}/.exec(messages.at(-1).text)[0];const customer=await browser.newPage({viewport:{width:390,height:900}});const submitted=await mobile(customer,link,{name,refund:false,popup:false,wrongPhone:false,signatureVariant,receipt:signatureVariant===1?{children:'three',business:'invoice'}:signatureVariant===2?null:{children:'two',business:'cash'}});await customer.close();
  const rows=(await db.query('select * from public.snote_customer_intake where car_id=$1 order by created_at desc,id desc',[carId])).rows;assert.equal(rows.length,count+1);const item=rows[0];assert.deepEqual(item.submission_payload.signature,submitted.signature);assert.deepEqual(item.submission_payload.receiptDetails,submitted.customer.receiptDetails);await dealer.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));await panel.locator('.snote-intake-request').nth(count).waitFor();return item;
 }
 async function choose(index,item){
  await panel.getByRole('button',{name:'입력정보 불러오기',exact:true}).nth(index).click();await dealer.waitForFunction(name=>document.getElementById('zc72-name').value===name,item.submission_payload.name);await panel.locator('.snote-intake-message.is-success').waitFor({state:'attached'});
 }
 async function expectContract(item,{print=false,label='selected'}={}){
  const signature=item.submission_payload.signature,expected=await dealer.evaluate(value=>snoteCustomerSignatureImage(value),signature);
  await dealer.getByRole('button',{name:'계약서 출력',exact:true}).click();await dealer.locator('#contract-overlay.open').waitFor();await dealer.evaluate(()=>snote251ContractCustomerTask);await dealer.evaluate(()=>zc75WriteQueue);
  const image=dealer.locator('#contract-paper [data-customer-contract-signature-image=buyer]');
  if(await image.getAttribute('src')!==expected)await dealer.screenshot({path:path.join(ARTIFACTS,'selected-signature-mismatch.png')});assert.equal(await image.getAttribute('src')===expected,true,'Contract must use the explicitly selected submission signature, even if canonical already has an older signature');assert.equal(await image.isVisible(),true);await image.evaluate(img=>img.decode());
  const canonical=await saved(carId);assert.deepEqual(canonical.payload.customerSignature,signature);assert.deepEqual(canonical.payload.receiptDetails,item.submission_payload.receiptDetails,'Selected receipt details must use the same explicit intake source as the signature');assert.equal(canonical.payload.intakeSource.requestId,item.id);assert.equal(canonical.payload.customerSignatureSignedAt,item.submission_payload.signedAt);assert.equal(Date.parse(canonical.payload.intakeSource.submittedAt),new Date(item.submitted_at).getTime());
  await dealer.evaluate(()=>buildContractPrintPages());const sources=await dealer.locator('#contract-print-pages [data-customer-contract-signature-image=buyer]').evaluateAll(images=>images.map(img=>img.getAttribute('src')));assert.equal(sources.length===2&&sources.every(source=>source===expected),true,'Both dealer and customer print copies must use the selected submission');
  if(print){await dealer.evaluate(()=>printContract());assert((await dealer.evaluate(()=>window.__selectedSignaturePrints))>0,'The actual print entry must wait for and print the selected signature: '+await dealer.locator('#toast').textContent());const pdf=await dealer.pdf({format:'A4',printBackground:true,preferCSSPageSize:true,path:path.join(ARTIFACTS,'same-car-'+label+'.pdf')});assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length,2);assert.match(pdf.toString('latin1'),/\/Width 640\s*\/Height 240/);await dealer.screenshot({path:path.join(ARTIFACTS,'same-car-'+label+'.png')});}
  return expected;
 }
 await dealer.evaluate(async()=>{window.__selectedSignaturePrints=0;window.print=()=>++window.__selectedSignaturePrints;const canvas=document.createElement('canvas');canvas.width=96;canvas.height=96;const ink=canvas.getContext('2d');ink.strokeStyle='#b92b43';ink.lineWidth=7;ink.strokeRect(12,12,72,72);window.__selectedSignatureStamp=URL.createObjectURL(await new Promise(resolve=>canvas.toBlob(resolve,'image/png')));window.snoteLoadDocumentStamp=async()=>window.__selectedSignatureStamp;});
 const first=await send('첫 번째 접수 고객',0);await choose(0,first);await dealer.locator('#snote214-save-customer').click();await dealer.waitForFunction(()=>!zc72SaleLoading);assert.equal((await saved(carId)).payload.intakeSource.requestId,first.id);
 const second=await send('두 번째 접수 고객',1);assert.equal(second.submission_payload.canonicalApplied,false);assert.equal((await saved(carId)).payload.intakeSource.requestId,first.id,'A second submission alone must preserve the original canonical customer');await choose(0,second);const secondImage=await expectContract(second,{print:true,label:'second'});
 await dealer.evaluate(async()=>{await closeContractPreview({discard:true});await openContractPreview();await snote251ContractCustomerTask;});assert.equal(await dealer.locator('#contract-paper [data-customer-contract-signature-image=buyer]').getAttribute('src')===secondImage,true,'Reopening must retain the saved selected signature');
 await dealer.evaluate(async()=>{await closeContractPreview({discard:true});closeSaleProgress();await openSaleProgress();});await panel.locator('.snote-intake-request').nth(1).waitFor();// The earlier auto-applied request must not adopt a newer request's customer version.
 await panel.getByRole('button',{name:'입력정보 불러오기',exact:true}).nth(1).click();
 await panel.locator('.snote-intake-message.is-error').waitFor({state:'attached'});
 assert.match(await panel.locator('.snote-intake-message').textContent(),/최신 고객 입력 상태/);
 assert.equal((await saved(carId)).payload.intakeSource.requestId,second.id);
 assert.notEqual(await dealer.evaluate(async carId=>snoteIntakeSignatureForSave(await zc72ReadCar(currentUser.username,carId))?.intakeSource?.requestId,carId),first.id);
 await dealer.evaluate(async()=>{await closeContractPreview({discard:true});closeSaleProgress();await openSaleProgress();});await choose(0,second);await dealer.locator('#snote214-save-customer').click();await dealer.waitForFunction(()=>!zc72SaleLoading);
 const sameName=await send('두 번째 접수 고객',2);assert.notDeepEqual(sameName.submission_payload.signature,second.submission_payload.signature);assert.equal((await saved(carId)).payload.intakeSource.requestId,second.id);await choose(0,sameName);await expectContract(sameName,{print:true,label:'same-name'});
 await dealer.evaluate(async()=>{await closeContractPreview({discard:true});closeSaleProgress();await openSaleProgress();});await panel.locator('.snote-intake-request').nth(2).waitFor();await choose(1,second);
 assert.equal(await dealer.evaluate(async carId=>snoteIntakeSignatureForSave(await zc72ReadCar(currentUser.username,carId)).intakeSource.requestId,carId),second.id);
 await dealer.locator('#zc72-name').fill('수정된 고객');assert.equal(await dealer.evaluate(async carId=>snoteIntakeSignatureForSave({...await zc72ReadCar(currentUser.username,carId),name:document.getElementById('zc72-name').value}),carId),null,'Name edits cannot relabel the selected original signature');await choose(1,second);
 await dealer.locator('#snote196-reset-btn').click();assert.equal(await dealer.evaluate(async carId=>snoteIntakeSignatureForSave(await zc72ReadCar(currentUser.username,carId)),carId),null,'Reset must clear pending selected signature');await choose(1,second);
 await dealer.evaluate(()=>closeSaleProgress());assert.equal(await dealer.evaluate(async carId=>snoteIntakeSignatureForSave(await zc72ReadCar(currentUser.username,carId)),carId),null,'Closing must erase the pending selected signature');
 await dealer.evaluate(async()=>{openVehicle('test-car-2');await openSaleProgress();});assert.equal(await dealer.evaluate(async carId=>snoteIntakeSignatureForSave(await zc72ReadCar(currentUser.username,carId)),carId),null,'A different vehicle cannot reuse the pending selected signature');
 console.log('PASS same-car second submission → selected original signature persisted → contract/reopened contract/both A4 print copies; stale reselect rejected; same name+phone uses explicit request ID; edit/reset/close/vehicle change clear pending selection');
}

async function runBrowser(){await initialize();browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});try{
 const dealer=await browser.newPage({viewport:{width:1280,height:1000}});await routeContext(dealer);await boot(dealer);const panel=dealer.locator('#snote-intake-panel');await panel.locator('.snote-intake-empty').waitFor();await panel.locator('#snote-intake-phone').fill('01012345678');await panel.getByRole('button',{name:'입력 링크 문자 보내기',exact:true}).click();await panel.locator('.snote-intake-message.is-success').waitFor({state:'attached'});const link=/https:\/\/s-note\.example\/customer\.html#[a-f0-9]{64}/.exec(messages.at(-1).text)[0];
 const customer=await browser.newPage({viewport:{width:390,height:900}});const submit=await mobile(customer,link,{receipt:{children:'two',business:'cash'}});const row=(await db.query('select * from public.snote_customer_intake')).rows[0];const canonical=await saved();assert.equal(row.submission_payload.name,'모바일 단계 고객');assert.equal(row.submission_payload.addressBase,'서울시 강남구 테스트로 1');assert.equal(row.submission_payload.mailingBase,'부산시 등기로 2');assert.equal(row.submission_payload.refundAccount,'1234567890123');assert.equal(row.submission_payload.flowVersion,'wizard-v1');assert.deepEqual(row.submission_payload.receiptDetails,submit.customer.receiptDetails);assert.deepEqual(canonical.payload.receiptDetails,submit.customer.receiptDetails);assert.match(row.submission_payload.identityCipher,/^smi1\.[a-f0-9]{24}\.[a-f0-9]{58}$/);assert.deepEqual(canonical.payload.customerSignature,row.submission_payload.signature);assert.equal(canonical.payload.customerSignatureSignedAt,row.submission_payload.signedAt);assert.equal(canonical.payload.intakeSource.requestId,row.id);assert(!JSON.stringify(row.submission_payload).includes(RAW13));assert(!JSON.stringify(canonical.payload).includes(RAW13));
 const duplicate=await requestIntake(submit);assert.equal(duplicate.alreadySubmitted,true);assert.deepEqual((await saved()).payload,canonical.payload);const view=apiResults.find(r=>r.action==='info').result;assert.equal(view.rrnEnabled,true);assert.equal(view.flowVersion,'wizard-v1');
 const writesBefore=counters.writes.length;await dealer.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));await dealer.waitForFunction(()=>document.getElementById('zc72-name').value==='모바일 단계 고객'&&document.getElementById('zc72-rrn').value==='000101-3000000');assert.equal(counters.writes.length,writesBefore,'Auto-fill must not overwrite canonical');assert.equal(await dealer.locator('#zc72-phone').inputValue(),'010-1234-5678');assert.equal(await dealer.locator('#zc74-refund-account').inputValue(),'1234567890123');
 await panel.getByRole('button',{name:'이미지 보기',exact:true}).first().click();
 const viewer=dealer.locator('.sale-doc-sheet');
 for(const slot of ['차주 신분증','공동명의자 신분증']){
   await viewer.getByRole('button',{name:slot+' 크게 보기',exact:true}).click();
   await dealer.locator('#zoom-overlay.open #zoom-image[alt="'+slot+'"]').waitFor({state:'visible'});
   await dealer.keyboard.press('Escape');await dealer.waitForFunction(()=>!document.getElementById('zoom-image').getAttribute('src'));
 }
 await viewer.getByRole('button',{name:'이미지 보기 닫기'}).click();assert.equal(await viewer.count(),0);
 console.log('PASS on-demand dealer-only ID viewer clears both images');
 console.log('PASS actual API+SQL+390px three-stage wizard, popup, signature clear/draw, final-only atomic submit, false company flag, idempotence, pristine auto-fill');
 await dealer.locator('#snote-sale-signature .snote-intake-signature-canvas').waitFor({state:'visible'});assert.match(await dealer.locator('#snote-sale-signature').textContent(),/고객 서명/);
 await dealer.getByRole('button',{name:'인수증 출력',exact:true}).click();await dealer.locator('#zc76-receipt-overlay').waitFor({state:'visible'});await dealer.locator('#snote215-receipt-signature').waitFor({state:'visible'});
 assert.equal(await dealer.locator('input[name=zc76-children][value=two]').isChecked(),true);assert.equal(await dealer.locator('input[name=zc76-biz][value=cash]').isChecked(),true);assert.equal(await dealer.locator('input[name=zc76-privacy-consent][value=yes]').isChecked(),true);for(const id of ['zc76-confirm-insurance','zc76-delegation','zc76-cash-confirm'])assert.equal(await dealer.locator('#'+id).isChecked(),true,'An expressly signed receipt choice must populate its matching receipt field');await dealer.screenshot({path:path.join(ARTIFACTS,'receipt-explicit-consent-preview.png')});await dealer.evaluate(async()=>{await zc76CloseReceipt({discard:true});await openSaleProgress();});await dealer.locator('#zc72-name').waitFor({state:'visible'});
 console.log('PASS public master checkbox/children/business/joint ownership → actual API v6 → canonical signed receipt fields → receipt preview');
 const preserved={signature:canonical.payload.customerSignature,signedAt:canonical.payload.customerSignatureSignedAt,source:canonical.payload.intakeSource};
 await dealer.locator('#zc72-name').fill('딜러 후속 수정');await dealer.locator('#snote214-save-customer').click();await dealer.waitForFunction(()=>!zc72SaleLoading);let after=await saved();assert.equal(after.payload.name,'딜러 후속 수정');assert.deepEqual(after.payload.customerSignature,preserved.signature);assert.equal(after.payload.customerSignatureSignedAt,preserved.signedAt);assert.deepEqual(after.payload.intakeSource,preserved.source);
 await dealer.getByRole('button',{name:'인수증 출력',exact:true}).click();await dealer.locator('#zc76-receipt-overlay').waitFor({state:'visible'});await dealer.evaluate(()=>snote252ReceiptSignatureTask);assert.equal(await dealer.locator('#snote215-receipt-signature').isHidden(),true,'A manually renamed customer cannot inherit a signature already observed under another name');assert.equal(await dealer.locator('#snote215-receipt-signature-image').getAttribute('src'),null);assert.equal(await dealer.locator('#zc76-receipt-overlay input[type="checkbox"]:checked').count(),0);await dealer.evaluate(()=>zc76CloseReceipt());
 const readBefore=requests.filter(r=>r.action==='read-rrn').length;await dealer.evaluate(async()=>{await openSaleProgress();});await panel.locator('.snote-intake-request').first().waitFor();assert.equal(await dealer.locator('#zc72-name').inputValue(),'딜러 후속 수정');assert.equal(requests.filter(r=>r.action==='read-rrn').length,readBefore,'Canonical intakeSource prevents re-applying old submission');assert.equal(await dealer.locator('#snote215-receipt-signature-image').getAttribute('src'),null);
 console.log('PASS original signature preview/receipt, no auto-checkbox consent, later dealer edits preserve signature/source and reopen does not reapply');
 await dealer.evaluate(async()=>{closeSaleProgress();openVehicle('test-car-2');await openSaleProgress();});await panel.locator('#snote-intake-phone').fill('01012345678');await panel.getByRole('button',{name:'입력 링크 문자 보내기',exact:true}).click();await panel.locator('.snote-intake-message.is-success').waitFor({state:'attached'});const link2=/https:\/\/s-note\.example\/customer\.html#[a-f0-9]{64}/.exec(messages.at(-1).text)[0];await dealer.locator('#zc72-name').fill('작성 중인 딜러 메모');
 const customer2=await browser.newPage({viewport:{width:320,height:900}});await mobile(customer2,link2,{name:'두 번째 모바일 고객',refund:false,popup:false,wrongPhone:false});const beforeDirtyLoad=counters.writes.length;await dealer.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));await panel.getByText(/새 입력이 도착/).waitFor();assert.equal(await dealer.locator('#zc72-name').inputValue(),'작성 중인 딜러 메모');assert.equal(counters.writes.length,beforeDirtyLoad);assert.equal((await saved('test-car-2')).payload.name,'두 번째 모바일 고객');await panel.getByRole('button',{name:'입력정보 불러오기',exact:true}).click();await dealer.waitForFunction(()=>document.getElementById('zc72-name').value==='두 번째 모바일 고객'&&document.getElementById('zc72-rrn').value==='000101-3000000');assert.equal(counters.writes.length,beforeDirtyLoad);
 await dealer.locator('#snote-sale-signature canvas').waitFor({state:'visible'});await dealer.locator('#snote196-reset-btn').click();assert.equal(await dealer.locator('#snote-sale-signature canvas').count(),0);assert.equal(await dealer.locator('#zc72-name').inputValue(),'');await dealer.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));await dealer.waitForTimeout(200);assert.equal(await dealer.locator('#snote-sale-signature canvas').count(),0);assert.deepEqual((await saved('test-car-2')).payload.customerSignature,requests.filter(r=>r.action==='submit').at(-1).signature);await panel.getByRole('button',{name:'입력정보 불러오기',exact:true}).click();await dealer.locator('#snote-sale-signature canvas').waitFor({state:'visible'});assert.equal(await dealer.locator('#zc72-name').inputValue(),'두 번째 모바일 고객');
 console.log('PASS sale reset clears signature preview and polling cannot restore it; original submission remains and explicit import restores it');
 console.log('PASS 320px wizard; submitted data survives independently while dealer dirty form stays unchanged until explicit load');
 if(process.env.SNOTE_INTAKE_WIZARD_CRITICAL_ONLY==='1'){console.log('PASS focused sales intake: 320/390px actual submit, atomic storage, receipt consent/defaults, dirty import and reset');return;}
 // Reproduce the production gap: the customer row exists but the signature lives only in its intake.
 await db.query("update public.zc_customers set payload=payload-'customerSignature'-'customerSignatureSignedAt'-'intakeSource' where car_id='test-car-2'");
 await dealer.setViewportSize({width:390,height:900});await dealer.evaluate(async()=>{closeSaleProgress();openVehicle('test-car-2');await openContractPreview();await snote251ContractCustomerTask;});
 await dealer.locator('#contract-overlay.open').waitFor();await dealer.evaluate(()=>snote251ContractCustomerTask);
 // The phone editor hides the A4 source. Verify the actual print copies, then its visible desktop preview.
 await dealer.waitForFunction(()=>document.querySelector('#contract-paper [data-customer-contract-signature-image=buyer]:not([hidden])')?.src.startsWith('data:image/png'));
 const mobileSources=await dealer.evaluate(()=>{buildContractPrintPages();return [...document.querySelectorAll('#contract-print-pages [data-customer-contract-signature-image=buyer]')].map(img=>img.src)});
 const mobileOriginal=await dealer.locator('#contract-paper [data-customer-contract-signature-image=buyer]').getAttribute('src');
 assert.equal(mobileSources.length,2);assert(mobileSources.every(source=>source===mobileOriginal));
 assert.match(await dealer.locator('#contract-paper [data-customer-contract-signature-image=buyer]').getAttribute('src'),/^data:image\/png/);
 assert.equal((await saved('test-car-2')).payload.customerSignature,undefined,'Display fallback must not blindly rewrite the saved customer');
 const wrongMatches=await dealer.evaluate(async()=>{const person=await zc72ReadCar(currentUser.username,'test-car-2');return Promise.all([{...person,name:'다른 고객'},{...person,phone:'01099998888'},{...person,intakeSource:{requestId:'unrelated-request'}}].map(async value=>(await window.snoteResolveDocumentCustomer(value)).customerSignature||null));});assert.deepEqual(wrongMatches,[null,null,null]);
 const repair=fs.readFileSync(ROOT+'/docs/repair-customer-intake-signature.sql','utf8');const beforeRepair=(await saved('test-car-2')).payload;
 assert.equal((await db.query(repair)).rows[0].repaired_customers,1);const repaired=(await saved('test-car-2')).payload;
 for(const key of Object.keys(beforeRepair))assert.deepEqual(repaired[key],beforeRepair[key]);assert.deepEqual(repaired.customerSignature,requests.filter(r=>r.action==='submit').at(-1).signature);assert.equal((await db.query(repair)).rows[0].repaired_customers,0);
 await dealer.screenshot({path:path.join(ARTIFACTS,'snote-v252-real-intake-mobile-contract.png')});
 console.log('PASS actual 390px mobile submission → existing unsigned customer → authenticated intake fallback → contract (인); metadata repair preserves all customer fields and is idempotent');


 await dealer.setViewportSize({width:1280,height:1000});
 await twoSubmissionSignatures(dealer);
 assert(counters.pinned.includes('snote_customer_save'),'Post-submission dealer edits must use the actor-pinned HTTP RPC transport');
 assert(popupMessages.some(message=>message.kind==='notify'&&message.tone==='error'),'Public validation failures must use shared message popups');assert(popupMessages.some(message=>message.kind==='confirm'),'Explicit dealer decisions must use shared confirmation popups');assert.deepEqual(counters.external,[]);assert.deepEqual(counters.errors,[]);console.log('COUNTERS',JSON.stringify({browserRequests:requests.length,uiWrites:counters.writes.length,pinnedRpc:counters.pinned.length,smsMocks:messages.length,apiResults:apiResults.map(r=>({action:r.action,status:r.status}))}));
 }finally{await browser.close();global.fetch=originalFetch;await db.close();}}

async function runImageChecks(){
 const local=await bootstrapCurrent();
 try{
  await local.exec(fs.readFileSync(ROOT+'/supabase/migrations/'+RECEIPT_MIGRATION,'utf8'));
  await local.exec(fs.readFileSync(ROOT+'/supabase/migrations/20261216103027_sales_intake_id_images.sql','utf8'));
  const link=await verified(local), call=(name,args)=>rpc(local,'service_role',null,name,args);
  const read=(slot,actor=ACTOR)=>rpc(local,'authenticated',actor,'snote_intake_read_id_image',{p_id:link.id,p_slot:slot});
  const base={p_token_hash:link.hash,p_session_hash:link.session}, context=await call('snote_intake_submit_context_v5',base);
  assert.equal(context.id,link.id);
  const {sealPhotos,openPhoto}=await import('../functions/_shared/intake-photos.mjs');
  const key=crypto.randomBytes(32);
  // Synthetic JPEG framing is used for codec tests. Browser tests use real canvas JPEGs.
  const photo=Buffer.concat([Buffer.from('ffd8ffc00008080064006401ffda0002','hex'),crypto.randomBytes(1000),Buffer.from('ffd9','hex')]).toString('base64');
  const docs=await sealPhotos({owner:photo,joint:photo},context,key);
  assert.notEqual(docs.owner,docs.joint);
  await assert.rejects(sealPhotos({owner:'AA=='},context,key));
  await assert.rejects(sealPhotos({other:photo},context,key));
  const args={...base,p_customer:CUSTOMER,p_consent_version:'2026-11-01',p_identity_cipher:CIPHER,p_signature:SIGNATURE,
    p_receipt_details:{children:'two',business:'cash',privacyConsent:true,insuranceConfirmed:true,delegationConfirmed:true,cashConfirmed:true,consentVersion:'receipt-v1'},
    p_request_id:link.id,p_documents:docs};
  const save=over=>call('snote_intake_submit_v5',{...args,...over});
  assert.equal((await save({p_session_hash:H('wrong')})).ok,false);
  assert.equal((await save({p_request_id:crypto.randomUUID()})).ok,false);
  assert.equal((await save({p_documents:{extra:docs.owner}})).ok,false);
  await assert.rejects(save({p_documents:{owner:docs.owner,joint:'!'.repeat(300)}}));
  assert.equal((await row(local,link)).submitted_at,null);
  assert.equal((await read('owner')).ok,false);
  const result=await save({});assert.equal(result.ok,true,result.code);
  assert(!(JSON.stringify(await row(local,link)).includes(docs.owner)));
  const retry=await save({p_documents:{owner:docs.joint}}); assert(!retry.ok||retry.alreadySubmitted);
  assert.deepEqual((await read('list')).slots,['owner','joint']);
  const owner=await read('owner');
  assert.equal(owner.ciphertext,docs.owner);assert.equal(await openPhoto(owner,[key]),photo);
  assert.equal(await openPhoto(await read('joint'),[key]),photo);
  for(const diff of [{slot:'joint'},{id:crypto.randomUUID()},{ownerId:OTHER},{companyId:OTHER_COMPANY},{carId:'other'}])
    await assert.rejects(openPhoto({...owner,...diff},[key]));
  assert.equal((await read('owner',OTHER)).ok,false);
  assert.equal((await read('list',OTHER)).ok,false);
  for(const role of ['anon','authenticated','service_role']){
    const access=await local.query("select has_table_privilege($1,'snote_intake_private.id_images','select,insert,update,delete') as direct",[role]);
    assert.equal(access.rows[0].direct,false);
  }
  await local.query("update snote_intake_private.id_images set accepted_at=now()-interval '31 days'");
  assert.equal((await read('owner')).ok,false);
  await local.query("delete from public.snote_customer_intake where id=$1",[link.id]);
  assert.equal((await local.query('select count(*)::int as n from snote_intake_private.id_images')).rows[0].n,0);
  console.log('PASS encrypted ID images, phone session, rollback, retries, permissions, owner/slot binding, expiry and deletion');
 }finally{await local.close()}
}

(async()=>{await runImageChecks();if(process.env.SNOTE_IMAGES_ONLY)return;await runSql(false);await runSql(true);await runBrowser();console.log('TOTAL SQL PASS',passed);})().catch(error=>{console.error(error.name,error.message);process.exitCode=1;});
