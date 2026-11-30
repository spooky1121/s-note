'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../snote-app-cloud.js'),'utf8');
const start=source.indexOf('// Company form library is separate'),end=source.indexOf('// These views',start);
assert(start>0&&end>start,'Use the shipped forms bridge without replacing authorization logic');
const company='11111111-1111-4111-8111-111111111111',actor='22222222-2222-4222-8222-222222222222',session='33333333-3333-4333-8333-333333333333';
function fixture(role){
 let currentRole=role,profileCurrent=true,requests=0,mutations=0;
 const user={role,username:'actor'},client={},profile={key:'profile',companyId:company,userId:actor};
 const bridgeClient={load:async()=>[],read:async()=>new Blob(['%PDF-1.7\n%%EOF'],{type:'application/pdf'}),upload:async()=>{mutations++;},remove:async()=>{mutations++;},reset(){}};
 const window={addEventListener(){},SnoteDealerFormsClient:{create:()=>bridgeClient}};
 const sandbox={window,console,Blob,FormData,AbortController,TextDecoder,setTimeout,clearTimeout,route:'dealerForms',currentUser:user,S:{ready:true,loading:false,client,user:{id:actor}},snoteNavigationSession:1,
  snoteWorkspaceVisible:()=>true,snoteCompanyActor:()=>({role:currentRole}),snoteProfileContext:()=>profile,snoteIdleVerifiedSessions:new Map([[client,{sessionId:session}]]),ownerAlias:()=> 'actor',snoteProfileCurrent:()=>profileCurrent,
  snoteProfilePinned:async()=>{requests++;return{user:{id:actor},session:{sessionId:session},token:'fixture-token'};},snoteIdleSessionId:s=>s.sessionId,
  fetch:async()=>new Response(new Blob(['%PDF-1.7\n%%EOF'],{type:'application/pdf'}),{status:200,headers:{'Content-Type':'application/pdf'}}),Response,
  $:()=>({textContent:''}),snotePageAllowed:()=>true,buildAlt(){}
 };
 vm.createContext(sandbox);vm.runInContext(source.slice(start,end),sandbox,{filename:'snote-app-cloud.js:forms'});
 return{bridge:window.snoteDealerFormsBridge,sandbox,get requests(){return requests;},get mutations(){return mutations;},switchRole(value){currentRole=value;user.role=value;},expire(){profileCurrent=false;}};
}
test('all workspace roles receive a bound read context; only accountants may mutate',async()=>{
 for(const role of ['dealer','admin','accountant']){
  const f=fixture(role),ctx=f.bridge.context();assert.equal(ctx.role,role);assert.equal(ctx.canManage,role==='accountant');assert.equal(f.bridge.current(ctx),true);
  await f.bridge.load(ctx);await f.bridge.read(ctx,{});
  for(const method of ['upload','remove']){
   if(role==='accountant')await f.bridge[method](ctx,{});
   else assert.throws(()=>f.bridge[method](ctx,{}),error=>error.code==='FORBIDDEN');
  }
  assert.equal(f.mutations,role==='accountant'?2:0);assert.equal(f.requests,0,'readonly mutation rejection happens before auth/network work');
 }
});
test('roles outside the workspace and stale role/profile contexts have no forms access',async()=>{
 for(const role of ['operator','unknown'])assert.equal(fixture(role).bridge.context(),null);
 const f=fixture('accountant'),ctx=f.bridge.context();f.switchRole('dealer');assert.equal(f.bridge.current(ctx),false);assert.throws(()=>f.bridge.upload(ctx,{}),e=>e.code==='FORMS_CONTEXT_CHANGED');
 const g=fixture('dealer'),old=g.bridge.context();g.expire();assert.equal(g.bridge.current(old),false);assert.throws(()=>g.bridge.read(old,{}),e=>e.code==='FORMS_CONTEXT_CHANGED');
});
test('shipped transport accepts PDF binary and preserves MIME without exposing storage paths',async()=>{
 const f=fixture('dealer'),ctx=f.bridge.context();f.sandbox.__context=ctx;
 const blob=await vm.runInContext("snote274FormsRequest(__context,{action:'read',id:'44444444-4444-4444-8444-444444444444',revision:1})",f.sandbox);
 assert.equal(blob.type,'application/pdf');assert.equal(await blob.text(),'%PDF-1.7\n%%EOF');assert.equal(f.requests,1);assert.equal('storageOwnerId' in ctx,false);assert.equal('token' in ctx,false);
});
