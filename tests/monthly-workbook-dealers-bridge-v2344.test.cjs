'use strict';
// Shipped parent guards and protocol, synthetic transport, no operational reads.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {pathToFileURL}=require('node:url');
const ROOT=path.resolve(__dirname,'..'),source=fs.readFileSync(path.join(ROOT,'snote-app-cloud.js'),'utf8');
function between(from,to){const start=source.indexOf(from),end=source.indexOf(to,start);assert(start>=0&&end>start,'Shipped source boundary '+from);return source.slice(start,end);}
const permissionSource=between('function snote216MonthlyPermission(){','function snote216MonthlySameActor(');
const dealerSource=between('function snote216MonthlyResult(ctx,data,fields){','function snote135MonthlyFinance(ctx){');
const boundedSource=between('async function snote315BoundedRead(query){','let snote315MediaReadPending=null;');
const COMPANY='11111111-1111-4111-8111-111111111111',OTHER='99999999-9999-4999-8999-999999999999';
const ACTOR='22222222-2222-4222-8222-222222222222',DEALER='33333333-3333-4333-8333-333333333333';
const helper=import(pathToFileURL(path.join(ROOT,'assets/monthly-workbook-dealers.js')).href);
const clone=value=>JSON.parse(JSON.stringify(value));
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};};
function member(id,name,role='dealer'){return{user_id:id,company_id:COMPANY,role,display_name:name,active:true};}
function inventory(){return{data:{companyId:COMPANY,datasets:[{dataset:'cars',ownerId:DEALER,revision:7,payload:[
 {id:'native-1',status:'판매완료',purchaseAt:'2026-11-01',soldAt:'2026-11-12',ownerId:'forged-other-owner',buy:987654321,customer:{phone:'SECRET_CUSTOMER'},vehicleMemo:'SECRET_MEMO'},
 {id:'native-2',status:'계약중',purchaseAt:'2026-10-10',soldAt:'2026-11-13',sell:876543210}
 ]}],owners:[{id:DEALER,name:'딜러',active:true,memberExists:true}]},error:null};}
function fixture({role='accountant'}={}){
 const events=new Map(),timers=new Map(),trace=[],posts=[];let timerId=0,resetCount=0;
 let frame={contentWindow:{postMessage:(message,origin)=>posts.push({message:clone(message),origin})}};
 const responses={directory:{data:[member(ACTOR,'관리자','admin'),member(DEALER,'딜러')],count:2,error:null},inventory:inventory()};
 function query(kind){
  const calls=[],q={select(...args){calls.push(['select',...args]);return q;},eq(...args){calls.push(['eq',...args]);return q;},in(...args){calls.push(['in',...args]);return q;},limit(...args){calls.push(['limit',...args]);return q;},abortSignal(signal){q.signal=signal;calls.push(['abortSignal']);return q;},then(resolve,reject){return Promise.resolve(responses[kind]).then(resolve,reject);}};
  trace.push({kind,calls,query:q});return q;
 }
 const client={from(table){assert.equal(table,'zc_members','No per-dealer dataset/customer reads');const q=query('directory');q.table=table;return q;},rpc(name,args){assert.equal(name,'snote_company_purchase_rows');const q=query('inventory');q.rpc={name,args:clone(args)};return q;}};
 const actor={username:'cld_'+ACTOR.replaceAll('-','').slice(0,18),role},cloudUser={id:ACTOR};
 const box={window:null,S:{ready:true,loading:false,busy:false,user:cloudUser,company:{id:COMPANY,name:'합성 상사'},client,members:[member(ACTOR,'경리',role)]},currentUser:actor,route:'monthly',location:{origin:'https://monthly.test'},AbortController,
  byId:id=>id==='monthly-ledger-frame'?frame:null,ownerAlias:id=>'cld_'+id.replaceAll('-','').slice(0,18),isFinanceManager:()=>['admin','accountant'].includes(box.currentUser?.role),snoteWorkspaceVisible:()=>true,
  setTimeout(fn,ms){const id=++timerId;timers.set(id,{fn,ms});return id;},clearTimeout:id=>timers.delete(id),
  snote216MonthlyPost:message=>frame.contentWindow.postMessage(message,box.location.origin),snote216MonthlyError:(code,message)=>Object.assign(Error(message),{code}),
  snote216ResetMonthly(){resetCount++;box.snote216MonthlyContext=null;},snote216MonthlyLoad:null,snote216MonthlyLoadCurrent:()=>false,snote216InitMonthly:async()=>false,
  snote135MonthlyFinance:()=>null,
  addEventListener(name,fn){const list=events.get(name)||[];list.push(fn);events.set(name,list);}
 };
 box.window=box;vm.createContext(box);
 vm.runInContext(permissionSource+'\n'+boundedSource+'\n'+dealerSource,box,{filename:'snote-app-cloud.js:monthly-dealer-bridge'});
 const context={...box.snote216MonthlyPermission(),key:'company:actor:frame-1',initialized:true,store:{}};box.snote216MonthlyContext=context;box.snote344MonthlyDealerModule=helper;
 return{box,context,responses,trace,posts,timers,events,get resets(){return resetCount;},get frame(){return frame;},replaceFrame(){frame={contentWindow:{postMessage:(message,origin)=>posts.push({message:clone(message),origin})}};},
  request(month='2026-11',extra={}){return{type:'SNOTE_MONTHLY_WORKBOOK_DEALERS_REQUEST',contextKey:context.key,requestId:'dealer-request-'+month,month,...extra};},
  async message(data,extra={}){for(const handler of events.get('message')||[])await handler({origin:box.location.origin,source:frame.contentWindow,data,...extra});},
  async runTimers(ms){for(const[id,timer]of[...timers])if(timer.ms===ms&&timers.delete(id))timer.fn();await new Promise(resolve=>setImmediate(resolve));}
 };
}
function activity(f){assert.equal(f.posts.length,1);assert.equal(f.posts[0].origin,'https://monthly.test');const message=f.posts[0].message;assert.equal(message.type,'SNOTE_MONTHLY_WORKBOOK_DEALERS');assert.equal(message.contextKey,f.context.key);return message.dealerActivity;}

test('actual iframe, origin, initialized context, role and request syntax are required before source reads',async()=>{
 for(const variant of ['origin','source','old-frame','context','request','long-request','month','zero-year','array','uninitialized','store','route','role']){
  const f=fixture(),data=f.request();let extra={};
  if(variant==='origin')extra.origin='https://other.test';
  if(variant==='source')extra.source={};
  if(variant==='old-frame'){extra.source=f.frame.contentWindow;f.replaceFrame();}
  if(variant==='context')data.contextKey='old-context';
  if(variant==='request')data.requestId='';
  if(variant==='long-request')data.requestId='x'.repeat(101);
  if(variant==='month')data.month='2026-13';
  if(variant==='zero-year')data.month='0000-11';
  if(variant==='uninitialized')f.context.initialized=false;
  if(variant==='store')f.context.store=null;
  if(variant==='route')f.box.route='buy';
  if(variant==='role')f.box.currentUser.role='dealer';
  await f.message(variant==='array'?[]:data,extra);
  assert.equal(f.trace.length,0,variant);assert.equal(f.posts.length,0,variant);
 }
});

test('accountant and admin read exact active company members plus one bounded company RPC, then emit only summary',async()=>{
 for(const role of ['accountant','admin']){
  const f=fixture({role});
  f.responses.inventory.data.datasets[0].payload[0].costs={acquisitionTax:34.429,repair:555678};
  await f.message(f.request());const result=activity(f);
  assert.deepEqual(result.acquisitionTax,{amountWon:344290,confirmedCount:1,missingAmounts:0,missingPurchaseDates:0});
  assert.doesNotMatch(JSON.stringify(f.posts),/34\.429|555678|costs/);
  assert.equal(result.ready,true);assert.equal(result.companyId,COMPANY);assert.equal(result.month,'2026-11');
  assert.deepEqual(result.dealers.map(row=>[row.name,row.buyCount,row.sellCount]),[['관리자',0,0],['딜러',1,1]]);
  assert.equal(f.trace.length,2);const[directory,cars]=f.trace;
  assert.deepEqual(clone(directory.calls.filter(call=>call[0]!=='abortSignal')),[
   ['select','user_id,company_id,role,display_name,active',{count:'exact'}],['eq','company_id',COMPANY],['eq','active',true],['in','role',['admin','dealer']],['limit',51]
  ]);
  assert.deepEqual(cars.query.rpc,{name:'snote_company_purchase_rows',args:{p_company:COMPANY}});
  assert(directory.query.signal instanceof AbortSignal);assert(cars.query.signal instanceof AbortSignal);assert.equal(f.timers.size,0,'Both read deadlines are cleared');
  const text=JSON.stringify(f.posts);
  for(const secret of ['SECRET_CUSTOMER','SECRET_MEMO','987654321','876543210','payload','purchaseAt','soldAt','native-1','forged-other-owner'])assert.equal(text.includes(secret),false,secret);
  assert.deepEqual(Object.keys(result.dealers[1]).sort(),['buyCount','memberId','missingPurchaseDates','missingSoldDates','name','sellCount']);
 }
});

test('incomplete, oversized, foreign-company and failed sources return unconfirmed without zero counts',async()=>{
 const cases=[
  ['missing exact count',f=>delete f.responses.directory.count],
  ['truncated count',f=>f.responses.directory.count=3],
  ['too many members',f=>{f.responses.directory.data=Array.from({length:51},()=>member(DEALER,'딜러'));f.responses.directory.count=51;}],
  ['directory failure',f=>f.responses.directory.error={code:'42501'}],
  ['inventory failure',f=>f.responses.inventory.error={code:'NETWORK'}],
  ['wrong company',f=>f.responses.inventory.data.companyId=OTHER],
  ['invalid member company',f=>f.responses.directory.data[0].company_id=OTHER],
  ['duplicate source',f=>f.responses.inventory.data.datasets.push(clone(f.responses.inventory.data.datasets[0]))],
  ['unbounded datasets',f=>f.responses.inventory.data.datasets=Array.from({length:2001},()=>clone(f.responses.inventory.data.datasets[0]))]
 ];
 for(const[name,edit]of cases){const f=fixture();edit(f);await f.message(f.request());const result=activity(f);assert.equal(result.ready,false,name);assert.equal(result.state,'unavailable',name);assert.equal('dealers'in result,false,name);assert.equal('buyCount'in result,false,name);assert.equal('sellCount'in result,false,name);assert(result.message.includes('기존 입력은 유지'),name);}
});

test('undated native vehicles remain unknown rather than manufactured zero counts',async()=>{
 const f=fixture();f.responses.inventory.data.datasets[0].payload.push({id:'undated',status:'판매완료',purchaseAt:'',soldAt:'2026-02-30'});
 await f.message(f.request());const row=activity(f).dealers.find(row=>row.memberId===DEALER);
 assert.equal(row.buyCount,null);assert.equal(row.sellCount,null);assert.equal(row.missingPurchaseDates,1);assert.equal(row.missingSoldDates,1);
});

test('concurrent month requests share the company reads and only the latest month may receive a response',async()=>{
 const f=fixture(),gate=deferred();f.responses.inventory=gate.promise;
 const earlier=f.message(f.request('2026-10')),latest=f.message(f.request('2026-11'));
 await new Promise(resolve=>setImmediate(resolve));assert.equal(f.trace.length,2,'One in-flight directory/RPC pair');
 gate.resolve(inventory());await Promise.all([earlier,latest]);
 assert.equal(activity(f).month,'2026-11');assert.equal(f.posts[0].message.requestId,'dealer-request-2026-11');
});

test('late actor, company, cloud client, route or workbook context changes discard the old response',async()=>{
 for(const variant of ['actor','company','client','cloud-user','role','route','context']){
  const f=fixture(),gate=deferred();f.responses.inventory=gate.promise;const pending=f.message(f.request());
  await new Promise(resolve=>setImmediate(resolve));assert.equal(f.trace.length,2);
  if(variant==='actor')f.box.currentUser={...f.box.currentUser};
  if(variant==='company')f.box.S.company={id:OTHER,name:'다른 상사'};
  if(variant==='client')f.box.S.client={};
  if(variant==='cloud-user')f.box.S.user={...f.box.S.user};
  if(variant==='role'){f.box.currentUser.role='admin';f.box.S.members[0].role='admin';}
  if(variant==='route')f.box.route='buy';
  if(variant==='context')f.box.snote216MonthlyContext={...f.context,key:'new-context'};
  gate.resolve(inventory());await pending;assert.equal(f.posts.length,0,variant);
 }
});

test('source deadlines abort both transports and retain an unconfirmed response',async()=>{
 const f=fixture(),never=deferred();f.responses.directory=never.promise;f.responses.inventory=never.promise;
 const pending=f.message(f.request());await new Promise(resolve=>setImmediate(resolve));
 assert.equal([...f.timers.values()].filter(timer=>timer.ms===12000).length,2);
 await f.runTimers(12000);await pending;
 assert(f.trace.every(row=>row.query.signal.aborted));assert.equal(activity(f).ready,false);assert.equal(f.timers.size,0);
});

test('refresh is debounced, scoped to the selected month, and never starts hidden or uninitialized workbooks',async()=>{
 const f=fixture();await f.message(f.request('2026-10'));f.posts.length=0;
 f.box.snote344RefreshMonthlyDealers();f.box.snote344RefreshMonthlyDealers();f.box.snote344RefreshMonthlyDealers();
 assert.equal([...f.timers.values()].filter(timer=>timer.ms===180).length,1);await f.runTimers(180);
 assert.equal(activity(f).month,'2026-10');assert.equal(f.trace.length,4,'One refreshed directory/RPC pair');
 f.posts.length=0;f.box.snote344RefreshMonthlyDealers();f.box.route='buy';await f.runTimers(180);assert.equal(f.trace.length,4);assert.equal(f.posts.length,0);
 f.box.route='monthly';f.context.initialized=false;f.box.snote344RefreshMonthlyDealers();assert.equal(f.timers.size,0);
});
