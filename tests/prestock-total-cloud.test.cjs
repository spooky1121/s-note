'use strict';
// Synthetic company/user fixtures only; no external service calls.
const assert=require('node:assert/strict'),{test}=require('node:test'),vm=require('node:vm');
const {readFileSync}=require('node:fs'),{join}=require('node:path');
const source=readFileSync(join(__dirname,'..','snote-app-cloud.js'),'utf8');
const between=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i);assert(i>=0&&j>i,'Missing implementation '+a);return source.slice(i,j);};
const implementation=between('let snote184FinanceSettingsState=null;','// Finance rows use the verified hydration body')+'\n'+between('function snoteCompanyActor(){','function snoteCompanyOwnerRows(){')+'\n'+between('function snoteCompanyPurchaseContext(){','function snoteCompanyPurchaseError(')+'\n'+source.match(/^function cloudKey\(dataset,owner\).*$/m)[0]+'\n'+between('function cloudSamePayload(left,right){','async function flush(){');
const NIL='00000000-0000-0000-0000-000000000000',COMPANY='00000000-0000-4000-8000-000000000101',OTHER='00000000-0000-4000-8000-000000000102',USER='00000000-0000-4000-8000-000000000201',KEY='finance_limits:'+NIL,STORAGE='synthetic-finance-limits';
const copy=x=>JSON.parse(JSON.stringify(x));
const wire=total=>[['합성 금융사',9200000,3,{preserve:'tuple-extra'}],{custom:{keep:['a','b']},_snote203_meta:{unrelated:{preserve:true},prestock:{total,bank:'합성 은행',account:'TEST-ACCOUNT',holder:'합성 상사',futureFlag:{preserve:1}}}},{unknown:{retain:true}}];
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const tick=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
const canonical=(payload,revision,companyId=COMPANY)=>({data:{ok:true,companyId,revision,payload}});
const remote=(payload,revision,extra={})=>({data:{company_id:COMPANY,dataset:'finance_limits',owner_id:NIL,revision,payload,...extra}});
function fixture({rows=wire(1000),revision=7,role='accountant',capture=true}={}){
 const calls={rpc:[],read:[],flush:0,writes:[],restore:[],status:[]},timers=new Map(),store=new Map();let timerId=0;
 const hooks={flush:()=>({ok:true}),rpc:()=>canonical(wire(2000),8),read:()=>remote(wire(2000),8)};
 const member={user_id:USER,company_id:COMPANY,active:true,role},user={id:USER};
 const client={rpc(name,args){calls.rpc.push({name,args:copy(args)});return hooks.rpc(name,args);},from(table){const record={table,select:null,filters:[]};calls.read.push(record);return {select(fields){record.select=fields;return this;},eq(k,v){record.filters.push([k,v]);return this;},maybeSingle(){return hooks.read(record);}};}};
 const S={client,user,company:{id:COMPANY},members:[member],ready:true,loading:false,revisions:new Map([[KEY,revision]]),queue:new Set(),saving:false,conflict:false};
 const localStorage={getItem:k=>store.get(k)??null};
 const sandbox={S,NIL,LEGACY:{finance_limits:STORAGE},window:{},currentUser:{username:'cld_'+USER.replace(/-/g,'').slice(0,18),role},snote220CatalogEpoch:1,SNOTE203_META:'_snote203_meta',structuredClone,cloudPendingWrites:new Map(),ownerAlias:uid=>'cld_'+uid.replace(/-/g,'').slice(0,18),kOf:(dataset,owner)=>dataset+':'+owner,isShared:dataset=>dataset==='finance_limits',localStorage,
  originalSet:function(key,value){assert.equal(this,localStorage);calls.writes.push({key,value});store.set(key,value);},restoreFinanceCompanies:payload=>calls.restore.push(copy(payload)),showStatus:(...args)=>calls.status.push(args),flush:()=>{calls.flush++;return hooks.flush();},setTimeout:(fn,ms)=>{const id=++timerId;timers.set(id,{fn,ms});return id;},clearTimeout:id=>timers.delete(id)};
 const context=vm.createContext(sandbox);vm.runInContext(implementation+'\nglobalThis.__test={capture:snote184CaptureFinanceSettings,snapshot:()=>snote184FinanceSettingsState,pending:()=>snote306PrestockTotalPending};',context);
 if(capture)sandbox.__test.capture(rows);
 return {calls,hooks,S,sandbox,member,store,timers,client,bridge:sandbox.window.snotePrestockSettingsBridge,update:total=>sandbox.window.snotePrestockSettingsBridge.updateTotal(total),snapshot:()=>copy(sandbox.__test.snapshot()),adopt:body=>sandbox.__test.capture(body),timeout(){assert.equal(timers.size,1);const [id,timer]=[...timers][0];assert.equal(timer.ms,15000);timers.delete(id);timer.fn();}};
}
function noApplied(f){assert.equal(f.calls.writes.length,0);assert.equal(f.calls.restore.length,0);}
function applied(f,payload,revision){assert.deepEqual(f.calls.writes,[{key:STORAGE,value:JSON.stringify(payload)}]);assert.deepEqual(f.calls.restore,[payload]);assert.deepEqual(f.snapshot().rows,payload);assert.equal(f.S.revisions.get(KEY),revision);assert.equal(f.sandbox.__test.pending(),null);assert.equal(f.timers.size,0);}

test('accountant total-only ACK preserves lenders, bank values, order and unknown metadata',async()=>{
 const f=fixture();f.store.set(STORAGE,JSON.stringify([['FOREIGN LEGACY TAB',1,1]]));assert.equal(f.bridge.canWrite(),false);assert.equal(f.bridge.canWriteTotal(),true);
 assert.deepEqual(copy(await f.update(2000)),{saved:true,total:2000});assert.deepEqual(f.calls.rpc,[{name:'snote_prestock_total_update',args:{p_company:COMPANY,p_expected:7,p_total:2000}}]);assert.equal(f.calls.flush,1);assert.equal(f.calls.read.length,0);applied(f,wire(2000),8);
});
test('admin same-value current-revision no-op and absent-dataset initial row use exact ACKs',async()=>{
 const f=fixture({role:'admin'});f.hooks.rpc=()=>canonical(wire(1000),7);assert.equal(f.bridge.canWrite(),true);await f.update(1000);applied(f,wire(1000),7);assert.equal(f.calls.read.length,0);
 const empty=fixture({rows:[],revision:0}),payload=[{_snote203_meta:{prestock:{total:0}}}];empty.hooks.rpc=()=>canonical(payload,1);await empty.update(0);applied(empty,payload,1);assert.equal(empty.calls.rpc[0].args.p_expected,0);
 const rows=[['금융사',3,4],{unknown:true}],next=[...rows,{_snote203_meta:{prestock:{total:2000}}}],missing=fixture({rows});missing.hooks.rpc=()=>canonical(next,8);await missing.update(2000);applied(missing,next,8);
});
test('invalid or coercible amounts fail before flush; largest supported integer succeeds',async()=>{
 for(const value of [null,undefined,'2000','',NaN,Infinity,-1,0.5,10000000000000,Number.MAX_SAFE_INTEGER]){const f=fixture();await assert.rejects(f.update(value),/원 단위 정수/);assert.equal(f.calls.flush,0);assert.equal(f.calls.rpc.length,0);noApplied(f);}
 const f=fixture(),payload=wire(9999999999999);f.hooks.rpc=()=>canonical(payload,8);await f.update(9999999999999);applied(f,payload,8);
});
test('role, membership, identity, scope and snapshot readiness fail closed',async()=>{
 const changes=[f=>f.member.role='dealer',f=>{f.member.role='dealer';f.sandbox.currentUser.role='dealer';},f=>f.member.active=false,f=>f.S.company={id:OTHER},f=>f.S.user={id:USER},f=>f.S.client={},f=>f.S.ready=false,f=>f.S.loading=true,f=>f.S.conflict=true,f=>f.sandbox.snote220CatalogEpoch++,f=>f.sandbox.currentUser={username:'foreign',role:'accountant'}];
 for(const change of changes){const f=fixture();change(f);assert.equal(f.bridge.canWriteTotal(),false);await assert.rejects(f.update(2000));assert.equal(f.calls.rpc.length,0);noApplied(f);}
 const f=fixture({capture:false});assert.equal(f.bridge.canWriteTotal(),false);await assert.rejects(f.update(2000));noApplied(f);
});
test('invalid hydrated payloads and invalid revisions never reach the total RPC',async()=>{
 for(const rows of [[null],['bad'],[{_snote203_meta:[]}],[{_snote203_meta:{}},{_snote203_meta:{}}],[{_snote203_meta:{prestock:null}}],[{_snote203_meta:{prestock:[]}}]]){const f=fixture({rows});await assert.rejects(f.update(2000),/PRESTOCK_TOTAL_INVALID_PAYLOAD/);assert.equal(f.calls.rpc.length,0);noApplied(f);}
 for(const revision of [-1,1.5,2147483648]){const f=fixture({revision});await assert.rejects(f.update(2000),/서버 버전/);assert.equal(f.calls.rpc.length,0);noApplied(f);}
});
test('local writes flush successfully first, then use the new hydrated revision',async()=>{
 for(const value of [{ok:false},{},null]){const f=fixture();f.hooks.flush=()=>value;await assert.rejects(f.update(2000),/대기 중인 변경사항/);assert.equal(f.calls.rpc.length,0);noApplied(f);assert.equal(f.sandbox.__test.pending(),null);}
 const f=fixture();f.hooks.flush=()=>{f.adopt(wire(1500));f.S.revisions.set(KEY,9);return {ok:true};};f.hooks.rpc=()=>canonical(wire(2000),10);await f.update(2000);assert.equal(f.calls.rpc[0].args.p_expected,9);applied(f,wire(2000),10);
});
test('pending save blocks another call and performs no optimistic mutation',async()=>{
 const f=fixture(),pending=deferred();f.hooks.rpc=()=>pending.promise;const task=f.update(2000);await tick();assert.equal(f.calls.rpc.length,1);noApplied(f);assert.deepEqual(f.snapshot().rows,wire(1000));await assert.rejects(f.update(3000),/저장 상태/);assert.equal(f.calls.rpc.length,1);pending.resolve(canonical(wire(2000),8));await task;applied(f,wire(2000),8);
});
test('lost response recovers only via exact company/dataset/owner/revision/full-payload readback',async()=>{
 const f=fixture();f.hooks.rpc=()=>{throw Error('Network interrupted');};await f.update(2000);applied(f,wire(2000),8);assert.deepEqual(f.calls.read,[{table:'zc_datasets',select:'company_id,dataset,owner_id,payload,revision',filters:[['company_id',COMPANY],['dataset','finance_limits'],['owner_id',NIL]]}]);
});
test('RPC timeout exact-readback ACK applies once; late RPC cannot overwrite it',async()=>{
 const f=fixture(),pending=deferred();f.hooks.rpc=()=>pending.promise;const task=f.update(2000);await tick();noApplied(f);f.timeout();await task;applied(f,wire(2000),8);pending.resolve(canonical(wire(9000),99));await tick();applied(f,wire(2000),8);
});
test('invalid or foreign RPC body requires independently exact readback',async()=>{
 for(const data of [null,{ok:false},canonical(wire(2000),8,OTHER).data,canonical(wire(2000),9).data,canonical(wire(3000),8).data]){const f=fixture();f.hooks.rpc=()=>({data});await f.update(2000);assert.equal(f.calls.read.length,1);applied(f,wire(2000),8);}
});
test('mismatched readback never acknowledges a lost response or changes local state',async()=>{
 const altered=wire(2000);altered[1]._snote203_meta.prestock.account='DIFFERENT';
 for(const reply of [remote(wire(2000),8,{company_id:OTHER}),remote(wire(2000),8,{dataset:'prestock'}),remote(wire(2000),8,{owner_id:USER}),remote(wire(2000),7),remote(wire(2000),9),remote(wire(2000),'8'),remote(wire(3000),8),remote(altered,8),{data:null},{data:remote(wire(2000),8).data,error:{code:'42501'}}]){const f=fixture();f.hooks.rpc=()=>{throw Error('network');};f.hooks.read=()=>reply;await assert.rejects(f.update(2000),/저장 결과를 확인하지 못했습니다/);noApplied(f);assert.equal(f.S.revisions.get(KEY),7);assert.deepEqual(f.snapshot().rows,wire(1000));assert.equal(f.sandbox.__test.pending(),null);}
});
test('explicit strict-stale conflict remains conflict even if remote matches attempted payload',async()=>{
 for(const error of [{code:'40001',message:'PRESTOCK_TOTAL_CONFLICT'},{code:'40001',message:'stale revision'}]){const f=fixture();f.hooks.rpc=()=>({error});await assert.rejects(f.update(2000),/다른 곳에서 설정/);assert.equal(f.calls.read.length,0);assert.equal(f.S.conflict,true);assert.equal(f.calls.status.length,1);noApplied(f);}
});
test('explicit auth, validation and RPC setup errors never become lost ACK success',async()=>{
 for(const code of ['42501','22023','22003','PGRST202','42883']){const f=fixture();f.hooks.rpc=()=>({error:{code,message:'synthetic rejection'}});await assert.rejects(f.update(2000),/승인하지 않았습니다/);assert.equal(f.calls.read.length,0);assert.equal(f.S.conflict,false);noApplied(f);assert.equal(f.sandbox.__test.pending(),null);}
});
test('context changes during flush or RPC reject old-context canonical data',async()=>{
 const changes=[f=>f.S.company={id:OTHER},f=>f.S.user={id:USER},f=>f.S.client={},f=>f.sandbox.currentUser={...f.sandbox.currentUser},f=>f.sandbox.snote220CatalogEpoch++,f=>{f.member.role='admin';f.sandbox.currentUser.role='admin';},f=>f.S.ready=false,f=>f.S.loading=true,f=>f.member.active=false];
 for(const phase of ['flush','rpc'])for(const change of changes){const f=fixture(),pending=deferred();f.hooks[phase]=()=>pending.promise;const task=f.update(2000);await tick();change(f);pending.resolve(phase==='flush'?{ok:true}:canonical(wire(2000),8));await assert.rejects(task,/로그인 또는 상사 연결/);noApplied(f);assert.equal(f.calls.read.length,0);if(phase==='flush')assert.equal(f.calls.rpc.length,0);assert.equal(f.sandbox.__test.pending(),null);}
});
test('local snapshot, revision or pending-write race rejects an earlier RPC ACK',async()=>{
 for(const change of [f=>f.adopt(wire(1800)),f=>f.S.revisions.set(KEY,9),f=>f.S.queue.add(KEY),f=>f.S.saving=true,f=>f.sandbox.cloudPendingWrites.set(KEY,{synthetic:true})]){const f=fixture(),pending=deferred();f.hooks.rpc=()=>pending.promise;const task=f.update(2000);await tick();change(f);pending.resolve(canonical(wire(2000),8));await assert.rejects(task,/저장 중 설정이 변경/);noApplied(f);assert.equal(f.calls.read.length,0);}
});
test('context or local-state changes during readback reject canonical data too',async()=>{
 for(const change of [f=>f.S.company={id:OTHER},f=>f.sandbox.currentUser={...f.sandbox.currentUser},f=>f.adopt(wire(1800)),f=>f.S.queue.add(KEY)]){const f=fixture(),pending=deferred();f.hooks.rpc=()=>{throw Error('network');};f.hooks.read=()=>pending.promise;const task=f.update(2000);await tick();assert.equal(f.calls.read.length,1);change(f);pending.resolve(remote(wire(2000),8));await assert.rejects(task);noApplied(f);assert.equal(f.sandbox.__test.pending(),null);}
});
test('uncertain failure cleans pending state and permits an exact retry',async()=>{
 const f=fixture();f.hooks.rpc=()=>{throw Error('network');};f.hooks.read=()=>({data:null});await assert.rejects(f.update(2000));noApplied(f);f.hooks.rpc=()=>canonical(wire(2000),8);await f.update(2000);assert.equal(f.calls.rpc.length,2);applied(f,wire(2000),8);
});
test('fallback readback deadline rejects safely, ignores late response and permits retry',async()=>{
 const f=fixture(),pending=deferred();f.hooks.rpc=()=>{throw Error('network');};f.hooks.read=()=>pending.promise;
 const task=f.update(2000);await tick();assert.equal(f.calls.read.length,1);noApplied(f);f.timeout();
 await assert.rejects(task,/저장 확인 응답이 지연/);noApplied(f);assert.equal(f.S.revisions.get(KEY),7);assert.equal(f.sandbox.__test.pending(),null);assert.equal(f.timers.size,0);
 pending.resolve(remote(wire(2000),8));await tick();noApplied(f);f.hooks.rpc=()=>canonical(wire(2000),8);await f.update(2000);applied(f,wire(2000),8);
});
test('same-value lost ACK accepts current revision, including the maximum revision no-op',async()=>{
 for(const revision of [7,2147483647]){const f=fixture({revision});f.hooks.rpc=()=>{throw Error('network');};f.hooks.read=()=>remote(wire(1000),revision);await f.update(1000);applied(f,wire(1000),revision);}
});
