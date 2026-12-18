import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../snote-app-cloud.js',import.meta.url),'utf8');
const start=source.indexOf('// Company listings use their own read-only projection');
const end=source.indexOf('// These views receive minimal',start);
assert(start>=0&&end>start);
const implementation=source.slice(start,end);
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return{promise,resolve};};
const copy=v=>JSON.parse(JSON.stringify(v));
function harness({role='dealer',data,response,pinGate,fetchGate,pinError}={}){
 const calls=[],timers=new Map();let counter=0,live=true,profileVersion=1;
 const actor={username:'alias-u1',role},user={id:'u1'},client={id:'synthetic-client'};
 const state={user,client,company:{id:'c1'},ready:true,loading:false};
 const member={user_id:'u1',company_id:'c1',role,active:true};
 const events={};let mounts=0;
 const scope={window:{addEventListener:(type,handler)=>{events[type]=handler;}},buildAlt:()=>mounts++,S:state,currentUser:actor,route:'companyListings',snoteNavigationSession:4,snote220CatalogEpoch:8,
  snoteWorkspaceVisible:()=>live,snotePageAllowed:()=>true,ownerAlias:id=>'alias-'+id,
  snoteCompanyActor:()=>member.active&&member.company_id===state.company.id&&member.user_id===state.user.id?member:null,
  snoteProfileContext:()=>({key:'profile-'+profileVersion,userId:state.user.id,companyId:state.company.id,client:state.client}),
  snoteProfileCurrent:context=>context.key==='profile-'+profileVersion&&context.companyId===state.company.id&&context.userId===state.user.id&&context.client===state.client,
  snoteProfilePinned:async()=>{if(pinGate)await pinGate.promise;if(pinError)throw pinError;return{url:'https://synthetic.supabase.co',key:'synthetic-public-key',token:'synthetic-user-jwt'};},
  fetch:async(url,options)=>{calls.push({url,options});if(fetchGate)await fetchGate.promise;return response||new Response(JSON.stringify(data??{companyId:'c1',complete:true,vehicles:[]}),{headers:{'Content-Type':'application/json'}});},
  AbortController,Uint8Array,TextDecoder,Promise,Blob,
  setTimeout:fn=>{const id=++counter;timers.set(id,fn);return id;},clearTimeout:id=>timers.delete(id)
 };
 vm.createContext(scope);vm.runInContext(implementation,scope);
 const bridge=scope.window.snoteCompanyListingsBridge;
 return{bridge,scope,state,member,calls,timers,events,mounts:()=>mounts,context:()=>bridge.context(),bumpProfile:()=>profileVersion++,hide:()=>{live=false;},timeout:()=>[...timers.values()].forEach(fn=>fn())};
}
for(const role of ['dealer','admin','accountant'])test(role+' uses only the company-safe RPC with a pinned token and no-store',async()=>{
 const h=harness({role}),ctx=h.context();assert.equal(ctx.role,role);assert.equal(h.bridge.current(ctx),true);
 assert.deepEqual(copy(await h.bridge.load(ctx)),{companyId:'c1',complete:true,vehicles:[]});assert.equal(h.calls.length,1);
 const {url,options}=h.calls[0];assert.equal(url,'https://synthetic.supabase.co/rest/v1/rpc/snote_company_listings');
 assert.deepEqual(JSON.parse(options.body),{p_company:'c1'});assert.equal(options.cache,'no-store');assert.equal(options.redirect,'error');assert.equal(options.credentials,'omit');
 assert.equal(options.headers.Authorization,'Bearer synthetic-user-jwt');assert.equal(h.timers.size,0);assert.equal(ctx.client,undefined);
});
test('forged contexts and inactive, hidden or wrong-route workspaces cannot read',async()=>{
 const h=harness(),ctx=h.context();assert.equal(h.bridge.current({...ctx}),false);await assert.rejects(h.bridge.load({...ctx}),{code:'CONTEXT_CHANGED'});assert.equal(h.calls.length,0);
 h.member.active=false;assert.equal(h.context(),null);h.member.active=true;h.scope.route='buy';assert.equal(h.context(),null);h.scope.route='companyListings';h.hide();assert.equal(h.context(),null);
});
for(const change of ['actor','user','company','role','navigation','epoch','client','profile'])test(change+' change while auth pins prevents the request',async()=>{
 const pinGate=deferred(),h=harness({pinGate}),ctx=h.context(),pending=h.bridge.load(ctx);
 if(change==='actor')h.scope.currentUser={...h.scope.currentUser};
 if(change==='user')h.state.user={id:'u2'};
 if(change==='company')h.state.company={id:'c2'};
 if(change==='role')h.member.role='admin';
 if(change==='navigation')h.scope.snoteNavigationSession++;
 if(change==='epoch')h.scope.snote220CatalogEpoch++;
 if(change==='client')h.state.client={id:'other'};
 if(change==='profile')h.bumpProfile();
 pinGate.resolve();await assert.rejects(pending,{code:'CONTEXT_CHANGED'});assert.equal(h.calls.length,0);assert.equal(h.timers.size,0);
});
test('a late response after route change cannot return rows',async()=>{
 const fetchGate=deferred(),h=harness({fetchGate}),ctx=h.context(),pending=h.bridge.load(ctx);
 await new Promise(r=>setImmediate(r));assert.equal(h.calls.length,1);h.scope.route='buy';fetchGate.resolve();
 await assert.rejects(pending,{code:'CONTEXT_CHANGED'});assert.equal(h.timers.size,0);
});
test('timeout and caller cancellation settle even if auth or transport ignores abort',async()=>{
 for(const stage of ['auth','fetch'])for(const kind of ['timeout','cancel']){
  const gate=deferred(),h=harness(stage==='auth'?{pinGate:gate}:{fetchGate:gate}),controller=new AbortController(),ctx=h.context(),pending=h.bridge.load(ctx,{signal:controller.signal});
  await new Promise(r=>setImmediate(r));if(kind==='timeout')h.timeout();else controller.abort();
  await assert.rejects(pending,{code:kind==='timeout'?'NETWORK':'CANCELLED'});assert.equal(h.timers.size,0);gate.resolve();
 }
});
for(const data of [{companyId:'c2',complete:true,vehicles:[]},{companyId:'c1',complete:false,vehicles:[]},{companyId:'c1',complete:true,vehicles:[],buy:99},{companyId:'c1',complete:true,vehicles:Array(5001).fill({})}])test('invalid/partial/cross-company envelope fails closed '+JSON.stringify(data).slice(0,65),async()=>{
 const h=harness({data});await assert.rejects(h.bridge.load(h.context()),{code:'INVALID_RESPONSE'});assert.equal(h.timers.size,0);
});
for(const [code,expected]of[['42501','FORBIDDEN'],['PGRST202','SETUP_REQUIRED']])test('server errors are mapped without displaying raw data '+code,async()=>{
 const h=harness({response:new Response(JSON.stringify({code,message:'private synthetic server detail'}),{status:code==='42501'?403:404})});
 await assert.rejects(h.bridge.load(h.context()),error=>error.code===expected&&!error.message.includes('private'));
});
test('oversized responses are canceled before JSON parsing',async()=>{
 const response=new Response(new ReadableStream({start(controller){controller.enqueue(new Uint8Array(8*1024*1024+1));controller.close();}}));
 const h=harness({response});await assert.rejects(h.bridge.load(h.context()),{code:'INVALID_RESPONSE'});assert.equal(h.timers.size,0);
});
test('back-forward cache restores only the authorized active listing route',()=>{
 const h=harness();h.events.pageshow({persisted:false});assert.equal(h.mounts(),0);
 h.events.pageshow({persisted:true});assert.equal(h.mounts(),1);
 h.scope.route='buy';h.events.pageshow({persisted:true});assert.equal(h.mounts(),1);
 h.scope.route='companyListings';h.hide();h.events.pageshow({persisted:true});assert.equal(h.mounts(),1);
});
test('session and verified-user pin failures revoke the listing instead of retaining a cached result',async()=>{
 for(const [pinError,code]of [[{code:'42501'},'FORBIDDEN'],[{status:401},'FORBIDDEN'],[{status:403},'FORBIDDEN'],[{code:'SNOTE_PROFILE_CONTEXT'},'CONTEXT_CHANGED']]){
  const h=harness({pinError});await assert.rejects(h.bridge.load(h.context()),{code});assert.equal(h.calls.length,0);assert.equal(h.timers.size,0);
 }
});
const thumbnailTarget={id:'synthetic-car',ownerId:'11111111-2222-4333-8444-555555555555'};
test('thumbnail reads use the same pinned scope and a dedicated binary endpoint, never a storage URL',async()=>{
 const bytes=Uint8Array.from([255,216,255,224,0,2,255,217]);
 const h=harness({response:new Response(bytes,{headers:{'Content-Type':'image/jpeg'}})}),blob=await h.bridge.thumbnail(h.context(),thumbnailTarget);
 assert.equal(blob.type,'image/jpeg');assert.equal(blob.size,bytes.length);assert.deepEqual(new Uint8Array(await blob.arrayBuffer()),bytes);
 const call=h.calls[0];assert.equal(call.url,'/api/company-listing-thumbnail');assert.equal(call.options.headers.apikey,undefined);
 assert.equal(call.options.headers.Authorization,'Bearer synthetic-user-jwt');assert.equal(call.options.cache,'no-store');assert.equal(call.options.redirect,'error');
 assert.deepEqual(JSON.parse(call.options.body),{companyId:'c1',...thumbnailTarget});assert.equal(h.timers.size,0);
});
test('an absent representative photo returns null without parsing JSON or creating an image',async()=>{
 const h=harness({response:new Response(null,{status:204})});assert.equal(await h.bridge.thumbnail(h.context(),thumbnailTarget),null);assert.equal(h.timers.size,0);
});
test('thumbnail target cannot override the company or request document/file identifiers',async()=>{
 for(const target of [{...thumbnailTarget,companyId:'c2'},{...thumbnailTarget,id:''},{...thumbnailTarget,id:'x'.repeat(201)},{...thumbnailTarget,id:'bad\ncar'},{...thumbnailTarget,ownerId:'bad'},{...thumbnailTarget,slot:'registration'},[]]){
  const h=harness();await assert.rejects(h.bridge.thumbnail(h.context(),target),{code:'INVALID_RESPONSE'});assert.equal(h.calls.length,0);
 }
});
test('thumbnail MIME and byte limits reject active/empty/oversized responses',async()=>{
 for(const [bytes,type]of [[new Uint8Array([60,115,118,103,62]),'image/svg+xml'],[new Uint8Array(0),'image/png'],[new Uint8Array(10*1024*1024+1),'image/jpeg']]){
  const h=harness({response:new Response(bytes,{headers:{'Content-Type':type}})});await assert.rejects(h.bridge.thumbnail(h.context(),thumbnailTarget),{code:'INVALID_RESPONSE'});assert.equal(h.timers.size,0);
 }
});
test('thumbnail authorization failure is fatal rather than an empty successful image',async()=>{
 const h=harness({response:new Response(JSON.stringify({ok:false,code:'FORBIDDEN'}),{status:403,headers:{'Content-Type':'application/json'}})});
 await assert.rejects(h.bridge.thumbnail(h.context(),thumbnailTarget),{code:'FORBIDDEN'});
});
test('a thumbnail completing after actor or route changes cannot return bytes',async()=>{
 for(const change of ['actor','route']){const gate=deferred(),h=harness({fetchGate:gate,response:new Response(new Uint8Array([1]),{headers:{'Content-Type':'image/png'}})}),pending=h.bridge.thumbnail(h.context(),thumbnailTarget);
  await new Promise(r=>setImmediate(r));if(change==='actor')h.scope.currentUser={...h.scope.currentUser};else h.scope.route='buy';gate.resolve();
  await assert.rejects(pending,{code:'CONTEXT_CHANGED'});assert.equal(h.timers.size,0);
 }
});
test('thumbnail cancellation also settles an uncooperative fetch',async()=>{
 const gate=deferred(),h=harness({fetchGate:gate}),controller=new AbortController(),pending=h.bridge.thumbnail(h.context(),thumbnailTarget,{signal:controller.signal});
 await new Promise(r=>setImmediate(r));controller.abort();await assert.rejects(pending,{code:'CANCELLED'});gate.resolve();assert.equal(h.timers.size,0);
});
test('an interrupted thumbnail response body is bounded by the request timeout',async()=>{
 const response=new Response(new ReadableStream({start(){}}),{headers:{'Content-Type':'image/png'}}),h=harness({response}),pending=h.bridge.thumbnail(h.context(),thumbnailTarget);
 await new Promise(r=>setImmediate(r));h.timeout();await assert.rejects(pending,{code:'NETWORK'});assert.equal(h.timers.size,0);
});
test('document availability reads only bounded kind metadata for the exact owner-qualified vehicle',async()=>{
 const data={companyId:'c1',...thumbnailTarget,kinds:['registration','inspection2']},h=harness({data});
 assert.deepEqual(copy(await h.bridge.documents(h.context(),thumbnailTarget)),data);
 assert.equal(h.calls[0].url,'https://synthetic.supabase.co/rest/v1/rpc/snote_company_listing_documents');
 assert.deepEqual(JSON.parse(h.calls[0].options.body),{p_company:'c1',p_owner:thumbnailTarget.ownerId,p_id:thumbnailTarget.id});
});
test('document metadata rejects other tenants, owners, kinds, duplicates, paths and oversized envelopes',async()=>{
 for(const altered of [{companyId:'c2'},{ownerId:'22222222-2222-4333-8444-555555555555'},{id:'other-car'},{kinds:['photos']},{kinds:['registration','registration']},{path:'private/path'}]){
  const h=harness({data:{companyId:'c1',...thumbnailTarget,kinds:['registration'],...altered}});await assert.rejects(h.bridge.documents(h.context(),thumbnailTarget),{code:'INVALID_RESPONSE'});
 }
 const h=harness({response:new Response(' '.repeat(65537))});await assert.rejects(h.bridge.documents(h.context(),thumbnailTarget),{code:'INVALID_RESPONSE'});
});
for(const kind of ['registration','inspection1','inspection2'])test('a registered '+kind+' is read through the document endpoint without accepting a path',async()=>{
 const h=harness({response:new Response(new Uint8Array([1,2,3]),{headers:{'Content-Type':'image/png'}})}),blob=await h.bridge.document(h.context(),thumbnailTarget,kind);
 assert.equal(blob.type,'image/png');assert.equal(blob.size,3);assert.equal(h.calls[0].url,'/api/company-listing-document');
 assert.deepEqual(JSON.parse(h.calls[0].options.body),{companyId:'c1',...thumbnailTarget,kind});assert.equal(h.calls[0].options.headers.apikey,undefined);
});
test('document read allows no group outside registration and the two performance records',async()=>{
 for(const kind of ['photos','customer','../registration','business','inspection3',null]){const h=harness();await assert.rejects(h.bridge.document(h.context(),thumbnailTarget,kind),{code:'INVALID_RESPONSE'});assert.equal(h.calls.length,0);}
});
test('removed documents return null and stale/revoked reads cannot return document bytes',async()=>{
 const missing=harness({response:new Response(null,{status:204})});assert.equal(await missing.bridge.document(missing.context(),thumbnailTarget,'registration'),null);
 const gate=deferred(),h=harness({fetchGate:gate,response:new Response(new Uint8Array([1]),{headers:{'Content-Type':'image/png'}})}),pending=h.bridge.document(h.context(),thumbnailTarget,'inspection1');
 await new Promise(r=>setImmediate(r));h.scope.currentUser={...h.scope.currentUser};gate.resolve();await assert.rejects(pending,{code:'CONTEXT_CHANGED'});
 const denied=harness({response:new Response(JSON.stringify({code:'FORBIDDEN'}),{status:403})});await assert.rejects(denied.bridge.document(denied.context(),thumbnailTarget,'registration'),{code:'FORBIDDEN'});
});
