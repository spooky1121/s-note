import test,{before,beforeEach,after} from 'node:test';
import assert from 'node:assert/strict';
import {onRequest} from '../functions/api/company-listing-document.js';
import {onRequest as thumbnail} from '../functions/api/company-listing-thumbnail.js';
import {API_POLICIES,API_OBSERVATION_PATHS,inspectAPIRequest} from '../functions/_shared/api-security.js';
const COMPANY='10000000-0000-4000-8000-000000000001',OWNER='20000000-0000-4000-8000-000000000001',ACTOR='20000000-0000-4000-8000-000000000002',SESSION='30000000-0000-4000-8000-000000000001';
const ENV={SUPABASE_URL:'https://document-test.supabase.co',SUPABASE_PUBLISHABLE_KEY:'synthetic-public',SUPABASE_SERVICE_ROLE_KEY:'synthetic-service-secret'};
const ORIGIN='https://document.example',PATH='/api/company-listing-document',JWT='synthetic.verified.jwt',BASE={companyId:COMPANY,ownerId:OWNER,id:'synthetic-document-car'};
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
let state,originalFetch;
function selected(kind){const mediaId='synthetic-'+kind;return{mediaId,mediaOwnerId:OWNER,path:[COMPANY,OWNER,encodeURIComponent(BASE.id),encodeURIComponent(mediaId)+'.png'].join('/'),mimeType:'image/png',size:PNG.length,createdAt:'2026-01-01T00:00:00.000Z'};}
function reset(kind='registration'){state={kind,calls:[],contexts:0,pointers:0,photo:selected(kind)};}
before(()=>{originalFetch=globalThis.fetch;globalThis.fetch=async(input,init)=>{
 const url=new URL(input),headers=new Headers(init.headers),body=init.body?JSON.parse(init.body):null;assert.equal(url.origin,ENV.SUPABASE_URL,'Tests may not reach a live service');assert.equal(init.redirect,'manual');assert.equal(init.cache,'no-store');state.calls.push({path:url.pathname,method:init.method,body});
 if(url.pathname.endsWith('/snote_company_listing_thumbnail_context')){state.contexts++;assert.equal(headers.get('apikey'),ENV.SUPABASE_PUBLISHABLE_KEY);assert.equal(headers.get('Authorization'),'Bearer '+JWT);assert.deepEqual(body,{p_company:COMPANY});if(state.denyContext||state.contexts>1&&state.revoke)return Response.json({code:'42501'},{status:403});return Response.json({ok:true,companyId:COMPANY,actorId:ACTOR,sessionId:state.contexts>1&&state.sessionChanged?ACTOR:SESSION});}
 assert.equal(headers.get('apikey'),ENV.SUPABASE_SERVICE_ROLE_KEY);assert.equal(headers.get('Authorization'),'Bearer '+ENV.SUPABASE_SERVICE_ROLE_KEY);
 if(url.pathname.endsWith('/snote_company_listing_document_pointer')){state.pointers++;assert.deepEqual(body,{p_actor:ACTOR,p_session:SESSION,p_company:COMPANY,p_owner:OWNER,p_id:BASE.id,p_kind:state.kind});if(state.denyPointer||state.pointers>1&&state.lateDeny)return Response.json({code:'42501'},{status:403});return Response.json({...{ok:true,companyId:COMPANY,ownerId:OWNER,id:BASE.id,kind:state.pointers>1&&state.lateWrongKind?'inspection2':state.kind,photo:state.pointers>1&&Object.hasOwn(state,'changed')?state.changed:state.photo},...(state.override||{})});}
 assert(url.pathname.startsWith('/storage/v1/object/zc-vehicle-private/'));assert.equal(url.pathname,'/storage/v1/object/zc-vehicle-private/'+state.photo.path.split('/').map(encodeURIComponent).join('/'));assert.equal(init.method,'GET');
 if(state.redirect)return new Response(null,{status:302,headers:{Location:'https://not-allowed.example/private'}});if(state.missing)return Response.json({error:'missing'},{status:404});return new Response(state.badImage?new Uint8Array(PNG.length):PNG,{headers:{'Content-Type':state.badMime?'application/pdf':'image/png'}});
};});
beforeEach(()=>reset());after(()=>{globalThis.fetch=originalFetch;});
async function call(body={...BASE,kind:state.kind},{handler=onRequest,headers={},method='POST',raw}={}){const response=await handler({request:new Request(ORIGIN+PATH,{method,headers:{Origin:ORIGIN,'Content-Type':'application/json',Authorization:'Bearer '+JWT,...headers},...(method==='POST'?{body:raw??JSON.stringify(body)}:{})}),env:ENV});return{response,status:response.status,...(response.status===204?{}:response.ok?{bytes:new Uint8Array(await response.arrayBuffer())}:{body:await response.json()})};}
function privateResult(value){assert.match(value.response.headers.get('Cache-Control'),/no-store.*private/);assert.equal(value.response.headers.get('Cross-Origin-Resource-Policy'),'same-origin');assert.equal(value.response.headers.get('X-Content-Type-Options'),'nosniff');assert.equal(value.response.headers.get('Location'),null);if(value.body)for(const secret of[ENV.SUPABASE_URL,ENV.SUPABASE_SERVICE_ROLE_KEY,state.photo?.path,'snote_private'])if(secret)assert(!JSON.stringify(value.body).includes(secret));}

test('each allowed document kind uses its fixed scoped service RPC and returns private image bytes after rechecks',async()=>{
 for(const kind of['registration','inspection1','inspection2']){reset(kind);const result=await call();assert.equal(result.status,200);assert.deepEqual(result.bytes,new Uint8Array(PNG));assert.equal(state.contexts,2);assert.equal(state.pointers,2);assert.equal(state.calls.length,5);assert(state.calls.filter(c=>c.path.includes('/rpc/')).every(c=>!c.path.endsWith('/snote_company_listing_thumbnail_pointer')));assert.equal(result.response.headers.get('Content-Disposition'),'inline; filename="vehicle-'+kind+'.png"');privateResult(result);}
});
test('document input is exactly four fields and cannot select photos, arbitrary groups or a client supplied path',async()=>{
 for(const body of[BASE,{...BASE,kind:'photos'},{...BASE,kind:'companyStamp'},{...BASE,kind:''},{...BASE,kind:null},{...BASE,kind:{}},{...BASE,kind:'registration',path:state.photo.path},{...BASE,kind:'registration',photoId:'client-chosen'},{...BASE,kind:'registration',action:'read'}]){state.calls=[];const r=await call(body);assert.equal(r.status,400);assert.equal(state.calls.length,0);privateResult(r);}
 const r=await call({...BASE,kind:'registration'},{handler:thumbnail});assert.equal(r.status,400,'The thumbnail handler never forwards a document kind');assert.equal(state.calls.length,0);
});
test('wrong kind, owner, company, malformed pointer or a document URL never reaches the private object',async()=>{
 for(const override of[{kind:'inspection1'},{kind:'photos'},{ownerId:ACTOR},{companyId:ACTOR},{id:'different-car'},{photo:{...state.photo,path:'https://not-allowed.example/document'}},{photo:{...state.photo,mimeType:'application/pdf'}}]){reset();state.override=override;const r=await call();assert([403,502].includes(r.status));assert.equal(state.calls.length,2);assert.equal(r.bytes,undefined);privateResult(r);}
});
test('missing documents return private 204 and never expose a file list or its storage identity',async()=>{
 for(const kind of['registration','inspection1','inspection2']){reset(kind);state.photo=null;const r=await call();assert.equal(r.status,204);assert.equal(state.calls.length,2);privateResult(r);}
 reset();state.missing=true;const r=await call();assert.equal(r.status,204);assert.equal(state.contexts,2);assert.equal(state.pointers,2);privateResult(r);
});
test('forbidden account/vehicle access and replacement, removal, session or kind changes suppress prepared document bytes',async()=>{
 for(const mutate of[()=>{state.denyContext=true;},()=>{state.denyPointer=true;},()=>{state.revoke=true;},()=>{state.lateDeny=true;},()=>{state.sessionChanged=true;},()=>{state.lateWrongKind=true;},()=>{state.changed=null;},()=>{state.changed={...state.photo,createdAt:'2026-01-02T00:00:00.000Z'};}]){reset();mutate();const r=await call();assert([403,409].includes(r.status));assert.equal(r.bytes,undefined);privateResult(r);}
});
test('document transport retains same-origin, bounded JSON, strict raster and redirect protections',async()=>{
 for(const options of[{method:'GET'},{headers:{Origin:'https://not-allowed.example'}},{headers:{Authorization:''}},{headers:{'Content-Type':'multipart/form-data'}},{raw:'x'.repeat(4097)}]){reset();const r=await call({...BASE,kind:'registration'},options);assert(r.status>=400);assert.equal(state.calls.length,0);privateResult(r);}
 for(const key of['redirect','badMime','badImage']){reset();state[key]=true;const r=await call();assert.equal(r.status,502);assert.equal(r.bytes,undefined);privateResult(r);}
});
test('document endpoint is separately registered and excluded from observed metadata, without broadening thumbnail inputs',()=>{
 assert.deepEqual(API_POLICIES[PATH].methods,['POST']);assert.equal(API_POLICIES[PATH].maximum,4096);assert.equal(API_OBSERVATION_PATHS.includes(PATH),false);assert.equal(API_OBSERVATION_PATHS.includes('/api/company-listing-thumbnail'),false);const req=new Request(ORIGIN+PATH,{method:'POST',headers:{Origin:ORIGIN,Authorization:'Bearer '+JWT,'Content-Type':'application/json'},body:JSON.stringify({...BASE,kind:'registration'})});assert.equal(inspectAPIRequest(req).response,undefined);
});
