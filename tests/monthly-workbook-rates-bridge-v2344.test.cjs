'use strict';
// Execute the shipped parent guards/handler; replace only the provider transport.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../snote-app-cloud.js'),'utf8');
function between(from,to){const start=source.indexOf(from),end=source.indexOf(to,start);assert(start>=0&&end>start,'Shipped source boundary '+from);return source.slice(start,end);}
const permissionSource=between('function snote216MonthlyPermission(){','function snote216MonthlySameActor(');
const rateSource=between('async function snote344MonthlyRates(ctx,data){','function snote135MonthlyFinance(ctx){');
const COMPANY='11111111-1111-4111-8111-111111111111',OTHER='99999999-9999-4999-8999-999999999999';
const ACTOR='22222222-2222-4222-8222-222222222222',DEALER='33333333-3333-4333-8333-333333333333';
const clone=value=>JSON.parse(JSON.stringify(value));
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};};
const fail=code=>Object.assign(Error('RAW_SERVER_SECRET'),{code});
const RATES={[DEALER]:{buyRate:1000,sellRate:2000,yardRate:null}};
function snapshot(month='2026-11',extra={}){return{companyId:COMPANY,userId:ACTOR,month,version:7,rates:clone(RATES),...extra};}
function fixture({mode='cloud',role='accountant'}={}){
 const posts=[],events=new Map(),calls=[],state={load:month=>snapshot(month),save:month=>snapshot(month,{version:8})};let frame,creates=0;
 const client={rpc(){throw Error('Parent must use provider, never forward child payload directly');}};
 const actor={username:mode==='cloud'?'cld_'+ACTOR.replaceAll('-','').slice(0,18):'demo-accountant',role,company:'체험 상사'},cloudUser={id:ACTOR};
 frame={contentWindow:{postMessage:(message,origin)=>posts.push({message:clone(message),origin})}};
 const module={
  createDealerRateStore(givenClient,identity,current){
   creates++;assert.equal(givenClient,client);assert.deepEqual(clone(identity),{companyId:COMPANY,userId:ACTOR});assert.equal(current(),true);
   return{async load(month){calls.push({kind:'load',month,current});return state.load(month);},async save(month,rates,version){calls.push({kind:'save',month,rates:clone(rates),version,current});return state.save(month,rates,version);}};
  },
  normalizeDealerRates(rates){
   // The provider's strict contract is injected so the bridge must call it.
   if(!rates||typeof rates!=='object'||Array.isArray(rates))throw fail('INVALID_DATA');
   const clean={};for(const[id,row]of Object.entries(rates)){
    if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)||!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).sort().join(',')!=='buyRate,sellRate,yardRate')throw fail('INVALID_DATA');
    for(const value of Object.values(row))if(value!==null&&(!Number.isSafeInteger(value)||value<0||value>999999999999))throw fail('INVALID_DATA');
    clean[id]={buyRate:row.buyRate,sellRate:row.sellRate,yardRate:row.yardRate};
   }return clean;
  },
  normalizeDealerRateSnapshot(value,identity){
   if(!value||!Number.isSafeInteger(value.version)||value.version<0||value.version>2147483647)throw fail('INVALID_DATA');
   if(value.companyId!==identity.companyId||value.userId!==identity.userId||value.month!==identity.month)throw fail('CONTEXT_CHANGED');
   return{companyId:value.companyId,userId:value.userId,month:value.month,version:value.version,rates:module.normalizeDealerRates(value.rates)};
  }
 };
 const box={window:null,location:{origin:'https://monthly.test'},route:'monthly',currentUser:actor,
  S:{ready:mode==='cloud',loading:false,busy:false,user:mode==='cloud'?cloudUser:null,company:mode==='cloud'?{id:COMPANY,name:'합성 상사'}:null,client:mode==='cloud'?client:null,members:[{user_id:ACTOR,company_id:COMPANY,active:true,role}]},
  byId:id=>id==='monthly-ledger-frame'?frame:null,ownerAlias:id=>'cld_'+id.replaceAll('-','').slice(0,18),isFinanceManager:()=>['admin','accountant'].includes(box.currentUser?.role),snoteWorkspaceVisible:()=>true,
  snote216MonthlyPost:message=>frame.contentWindow.postMessage(message,box.location.origin),snote216MonthlyError:(code,message)=>Object.assign(Error(message),{code}),snote216ResetMonthly(){box.snote216MonthlyContext=null;},
  snote216MonthlyLoad:null,snote216MonthlyLoadCurrent:()=>false,snote216InitMonthly:async()=>false,snote344MonthlyRatesModule:Promise.resolve(module),clearTimeout(){},
  addEventListener(name,handler){const list=events.get(name)||[];list.push(handler);events.set(name,list);}
 };
 box.window=box;vm.createContext(box);vm.runInContext(permissionSource+'\n'+rateSource,box,{filename:'snote-app-cloud.js:monthly-rate-bridge'});
 const context={...box.snote216MonthlyPermission(),key:'company:actor:rates-frame',initialized:true,store:{}};box.snote216MonthlyContext=context;
 return{box,context,posts,calls,state,module,get creates(){return creates;},get frame(){return frame;},replaceFrame(){frame={contentWindow:{postMessage:(message,origin)=>posts.push({message:clone(message),origin})}};},
  request(type='LOAD',extra={}){return{type:'SNOTE_MONTHLY_RATE_'+type,contextKey:context.key,requestId:'rate-'+type.toLowerCase(),month:'2026-11',...(type==='SAVE'?{rates:clone(RATES),expectedVersion:7}:{}),...extra};},
  async message(data,extra={}){for(const handler of events.get('message')||[])await handler({origin:box.location.origin,source:frame.contentWindow,data,...extra});}
 };
}
function result(f){assert.equal(f.posts.length,1);assert.equal(f.posts[0].origin,'https://monthly.test');const message=f.posts[0].message;assert.equal(message.type,'SNOTE_MONTHLY_RATE_RESULT');assert.equal(message.contextKey,f.context.key);return message;}

test('rate requests require the actual frame, same origin, initialized verified context and valid month',async()=>{
 for(const variant of ['origin','source','old-frame','context','request','long-request','month','zero-year','array','uninitialized','store','route','role']){
  const f=fixture(),data=f.request();let extra={};
  if(variant==='origin')extra.origin='https://other.test';if(variant==='source')extra.source={};
  if(variant==='old-frame'){extra.source=f.frame.contentWindow;f.replaceFrame();}
  if(variant==='context')data.contextKey='old-context';if(variant==='request')data.requestId='';if(variant==='long-request')data.requestId='x'.repeat(101);
  if(variant==='month')data.month='2026-13';if(variant==='zero-year')data.month='0000-11';if(variant==='uninitialized')f.context.initialized=false;
  if(variant==='store')f.context.store=null;if(variant==='route')f.box.route='buy';if(variant==='role')f.box.currentUser.role='dealer';
  await f.message(variant==='array'?[]:data,extra);assert.equal(f.calls.length,0,variant);assert.equal(f.creates,0,variant);assert.equal(f.posts.length,0,variant);
 }
});

test('both rate load and save reject demo mode without creating a provider',async()=>{
 for(const type of ['LOAD','SAVE']){const f=fixture({mode:'demo'});await f.message(f.request(type));const reply=result(f);assert.equal(reply.state,'error');assert.equal(reply.code,'FORBIDDEN');assert.equal(f.creates,0);assert.equal(f.calls.length,0);}
});

test('invalid explicit scope, expected version and rate payload never call provider load/save',async()=>{
 const edits=[
  data=>data.companyId=OTHER,data=>data.userId=DEALER,data=>delete data.expectedVersion,data=>data.expectedVersion=-1,data=>data.expectedVersion=1.5,data=>data.expectedVersion='7',data=>data.expectedVersion=2147483648,
  data=>data.rates=null,data=>data.rates[DEALER].buyRate=-1,data=>data.rates[DEALER].sellRate=1.2,data=>data.rates[DEALER].yardRate=1000000000000,
  data=>data.rates[DEALER].rawFinancialPayload='SECRET',data=>data.rates.foreign=data.rates[DEALER]
 ];
 for(const edit of edits){const f=fixture(),data=f.request('SAVE');edit(data);await f.message(data);const reply=result(f);assert.equal(reply.state,'error');assert.equal(reply.code,'INVALID_DATA');assert.equal(f.calls.length,0);assert.equal('rates'in reply,false);assert.equal('snapshot'in reply,false);}
});

test('load and save pass only the selected month and normalized rate contract to the identity-bound provider',async()=>{
 for(const role of ['accountant','admin']){
  const f=fixture({role});await f.message(f.request('LOAD',{companyId:COMPANY,userId:ACTOR,raw:'SECRET_RAW_INPUT'}));let reply=result(f);
  assert.equal(reply.state,'loaded');assert.equal(reply.month,'2026-11');assert.equal(reply.snapshot.version,7);assert.equal(f.creates,1);assert.equal(f.calls[0].kind,'load');assert.equal(f.calls[0].month,'2026-11');
  f.posts.length=0;await f.message(f.request('SAVE',{companyId:COMPANY,userId:ACTOR,ownerId:OTHER,snapshot:{secret:'SECRET_SNAPSHOT'},requestId:'separate-save'}));reply=result(f);
  assert.equal(reply.state,'saved');assert.equal(reply.requestId,'separate-save');assert.equal(reply.snapshot.version,8);assert.equal(f.creates,1,'Provider is reused only in the bound workbook context');
  assert.deepEqual({...f.calls[1],current:undefined},{kind:'save',month:'2026-11',rates:RATES,version:7,current:undefined});
  assert.equal(JSON.stringify(f.posts).includes('SECRET'),false);assert.equal(JSON.stringify(f.calls[1].rates).includes(OTHER),false);
 }
});

test('provider module loading and transport awaits both suppress stale actor/company/client/user/route/context replies',async()=>{
 for(const stage of ['module','transport'])for(const variant of ['actor','company','client','cloud-user','role','route','context']){
  const f=fixture(),gate=deferred();if(stage==='module')f.box.snote344MonthlyRatesModule=gate.promise;else f.state.load=()=>gate.promise;
  const pending=f.message(f.request());await new Promise(resolve=>setImmediate(resolve));
  if(variant==='actor')f.box.currentUser={...f.box.currentUser};if(variant==='company')f.box.S.company={id:OTHER};if(variant==='client')f.box.S.client={};
  if(variant==='cloud-user')f.box.S.user={...f.box.S.user};if(variant==='role'){f.box.currentUser.role='admin';f.box.S.members[0].role='admin';}if(variant==='route')f.box.route='buy';if(variant==='context')f.box.snote216MonthlyContext={...f.context,key:'new-context'};
  gate.resolve(stage==='module'?f.module:snapshot());await pending;assert.equal(f.posts.length,0,stage+' '+variant);if(stage==='module')assert.equal(f.creates,0,variant);
 }
});

test('concurrent rate requests retain separate request IDs, months and results when replies arrive out of order',async()=>{
 const f=fixture(),early=deferred(),late=deferred();f.state.load=month=>month==='2026-10'?early.promise:late.promise;
 const first=f.message(f.request('LOAD',{month:'2026-10',requestId:'october'})),second=f.message(f.request('LOAD',{requestId:'november'}));await new Promise(resolve=>setImmediate(resolve));
 assert.equal(f.calls.length,2);assert.equal(f.creates,1);late.resolve(snapshot());await second;early.resolve(snapshot('2026-10'));await first;
 assert.deepEqual(f.posts.map(row=>[row.message.requestId,row.message.month,row.message.snapshot.month]),[['november','2026-11','2026-11'],['october','2026-10','2026-10']]);
});

test('conflicts include only a normalized current-scope snapshot; foreign snapshots are omitted',async()=>{
 for(const variant of ['current','company','user','month','invalid-rate']){
  const f=fixture(),remote=snapshot();if(variant==='company')remote.companyId=OTHER;if(variant==='user')remote.userId=DEALER;if(variant==='month')remote.month='2026-10';if(variant==='invalid-rate')remote.rates[DEALER].buyRate=-1;
  remote.raw='SECRET_PROVIDER_PAYLOAD';f.state.save=()=>{throw Object.assign(fail('CONFLICT'),{snapshot:remote});};await f.message(f.request('SAVE'));const reply=result(f);
  assert.equal(reply.state,'conflict');assert.equal(reply.code,'CONFLICT');assert.equal('snapshot'in reply,variant==='current');if(reply.snapshot)assert.equal(reply.snapshot.version,7);assert.equal(JSON.stringify(reply).includes('SECRET'),false);
 }
});

test('invalid result identities and provider errors produce safe errors without echoing raw responses',async()=>{
 for(const variant of ['company','user','month','version','forbidden','network','unknown']){
  const f=fixture(),remote=snapshot();
  if(variant==='company')remote.companyId=OTHER;if(variant==='user')remote.userId=DEALER;if(variant==='month')remote.month='2026-10';if(variant==='version')remote.version=2147483648;
  f.state.load=()=>{if(['forbidden','network','unknown'].includes(variant))throw fail(variant==='forbidden'?'FORBIDDEN':variant==='network'?'NETWORK':'UNEXPECTED');return{...remote,raw:'SECRET_RAW_RESPONSE'};};
  await f.message(f.request());const reply=result(f);assert.equal(reply.state,'error');assert.equal(reply.code,['company','user','month'].includes(variant)?'CONTEXT_CHANGED':variant==='version'?'INVALID_DATA':variant==='forbidden'?'FORBIDDEN':'NETWORK');assert.equal('snapshot'in reply,false);assert.equal(JSON.stringify(reply).includes('SECRET'),false);
 }
});

test('shipped rate provider receives only verified identity and exact month/rate/version RPC arguments',async()=>{
 const {pathToFileURL}=require('node:url'),provider=await import(pathToFileURL(path.join(__dirname,'../assets/monthly-dealer-rates-cloud.js')).href),f=fixture(),rpc=[];
 // VM objects cross realms in this test only; browser modules share one realm.
 f.box.snote344MonthlyRatesModule=Promise.resolve({
  createDealerRateStore:(client,identity,current)=>provider.createDealerRateStore(client,clone(identity),current),
  normalizeDealerRates:rates=>provider.normalizeDealerRates(clone(rates)),
  normalizeDealerRateSnapshot:(value,expected)=>provider.normalizeDealerRateSnapshot(clone(value),clone(expected))
 });
 f.box.S.client.rpc=async(name,args)=>{rpc.push({name,args:clone(args)});return{data:snapshot(args.p_month,{version:name.endsWith('_save')?8:7}),error:null};};
 await f.message(f.request());assert.equal(result(f).state,'loaded');f.posts.length=0;
 await f.message(f.request('SAVE',{ownerId:OTHER,raw:'SECRET_CHILD_PAYLOAD'}));assert.equal(result(f).state,'saved');
 assert.deepEqual(rpc,[
  {name:'snote_monthly_dealer_rates_load',args:{p_expected_company_id:COMPANY,p_expected_user_id:ACTOR,p_month:'2026-11'}},
  {name:'snote_monthly_dealer_rates_save',args:{p_expected_company_id:COMPANY,p_expected_user_id:ACTOR,p_month:'2026-11',p_rates:RATES,p_expected_version:7}}
 ]);
 assert.equal(JSON.stringify(rpc).includes('SECRET'),false);
});
