'use strict';
// Local timing probe. Authentication, database and HTTP are fixture-only.
// LOGIN_OTHER_ROOT may point to a CNOTE checkout with its browser dependencies.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {chromium}=require('./encar/node_modules/playwright');
const out=process.env.LOGIN_TIMING_OUT||'/tmp/vehicle-login-after.json';
const root=path.resolve(__dirname,'..');
const sites=[root,...process.env.LOGIN_OTHER_ROOT?[path.resolve(process.env.LOGIN_OTHER_ROOT)]:[]];
const trace=process.env.LOGIN_PROFILE_CPU==='1';
const runs=[],repeat=Number(process.env.LOGIN_REPEATS||3);
async function sample(browser,dir,width,latency,size){
 const {backend,boot,constants:{USER,COMPANY}}=require(path.join(dir,'tests/normal-login.browser.cjs'));
 const state=backend(),from=state.from,rpc=state.rpc,app=dir===root?'S-NOTE':'CNOTE';
 state.rpc=(label,input)=>{
  if(input.name!=='snote_login_company'||!state.valid(input.token))return rpc(label,input);
  state.rpcCalls.push({label,name:input.name});
  return {data:{userId:USER,active:true,company:{id:COMPANY,name:'가상 로그인 상사',rrn_enabled:false},
   members:[{user_id:USER,company_id:COMPANY,active:true,role:'dealer',display_name:'가상 딜러',phone:''}]},error:null};
 };
 state.from=(label,args)=>{
  const res=from(label,args);
  if(args.table==='zc_datasets'&&size>1)for(const row of [res.data].flat())if(row?.dataset==='cars'){
   const raw=row.payload[0];
   row.payload=Array.from({length:size},(_,i)=>({...raw,id:'test-car-'+i,model:'현대 가상차량 '+i,plate:(10+i)+'가1234',purchaseAt:'2026-11-01',year:2024,km:40000,buy:12000000,sell:15000000,moneyUnit:'KRW'}));
  }
  return res;
 };
 const f=await boot(browser,state,'login-'+app,{width}),p=f.page;
 try{
  const cdp=trace?await p.context().newCDPSession(p):null;
  if(cdp)await cdp.send('Profiler.enable');
  await p.evaluate(({latency,app})=>{
   const log=window.__loginTiming={operations:[],render:[],tasks:[],sdkReady:!!__normalState.client};
   const now=()=>Math.round((performance.now()-log.start)*10)/10;
   // Only operation names and times are retained, never call arguments.
   for(const [name,label] of Object.entries({__normalAuth:'auth',__normalFrom:'table',__normalRpc:'rpc',__normalGetUser:'session',__normalDownload:'image'})){
    const fn=window[name];
    window[name]=async function(...args){
     if(log.start==null)return fn(...args);
     const key=label==='table'?args[0].table+(args[0].table==='zc_members'?(args[0].single?'.self':'.active'):''):label==='rpc'?args[0].name:label;
     const item={key,start:now()};log.operations.push(item);
     if(latency)await new Promise(r=>setTimeout(r,latency));
     try{return await fn(...args);}finally{item.end=now();}
    };
   }
   for(const name of ['hashPassword','zc80RememberLogin','enterWorkspace','loadCarsForUser','getAllAccounts','buildStats','navigate','renderCars','snoteEnterWorkspaceRoute']){
    const fn=window[name];if(typeof fn!=='function')continue;
    window[name]=function(...args){
     if(log.start==null)return fn.apply(this,args);
     const item={key:name,start:now()};log.render.push(item);
     const value=fn.apply(this,args);
     if(value&&typeof value.then==='function')return value.finally(()=>{item.end=now();});
     item.end=now();return value;
    };
   }
   if(PerformanceObserver.supportedEntryTypes.includes('longtask'))new PerformanceObserver(list=>{
    for(const e of list.getEntries())if(e.startTime>=log.start)log.tasks.push([Math.round(e.startTime-log.start),Math.round(e.duration)]);
   }).observe({type:'longtask'});
   const home=window.snoteHomeDashboardBridge;
   if(home&&Object.getOwnPropertyDescriptor(home,'snapshot')?.writable){
    const snapshot=home.snapshot;
    home.snapshot=function(...args){
     if(log.start==null)return snapshot.apply(this,args);
     const item={key:'snapshot',start:now()};log.render.push(item);
     try{return snapshot.apply(this,args);}finally{item.end=now();}
    };
   }
   const main=document.querySelector('#snote-app main.content');log.transition=[];
   if(main)new MutationObserver(()=>{if(log.start)log.transition.push([now(),main.getAttribute('data-route-transition')]);}).observe(main,{attributes:true,attributeFilter:['data-route-transition']});
   const gate=document.getElementById('zc-cloud-gate');
   new MutationObserver(()=>{if(log.start&&gate.hidden&&log.gate==null)log.gate=now();}).observe(gate,{attributes:true,attributeFilter:['hidden']});
   document.getElementById('zc-cloud-submit').addEventListener('click',()=>{
    log.start=performance.now();
    function paint(){
     const element=document.querySelector(app==='CNOTE'?'#cn-page':'#snote-dashboard-home');
     if(__normalState.ready&&!__normalState.busy&&gate.hidden&&route==='dashboard'&&element?.getClientRects().length&&element.innerText.trim()&&getComputedStyle(element).visibility==='visible'&&!element.closest('[inert],[data-route-transition]')){
      log.dashboard=now();
      requestAnimationFrame(()=>{log.frame=now();});
     }else requestAnimationFrame(paint);
    }
    requestAnimationFrame(paint);
   },{capture:true,once:true});
  },{latency,app});
  if(cdp)await cdp.send('Profiler.start');
  await f.login();await p.waitForFunction(()=>__loginTiming.frame>0,null,{timeout:12000});
  const log=await p.evaluate(()=>{const {start,...rest}=__loginTiming;return {...rest,carCount:cars.length};});
  if(cdp){
   const {profile}=await cdp.send('Profiler.stop');
   const nodeById=new Map(profile.nodes.map(n=>[n.id,n])),cpu={};
   for(const node of profile.nodes)for(const id of node.children||[])nodeById.get(id).parent=node;
   // Count a sample at most once within each ancestor. Distinct ancestors overlap.
   for(const id of profile.samples){
    const seen=new Set();
    for(let node=nodeById.get(id);node;node=node.parent){
     const frame=node.callFrame;
     if(!frame.functionName||!frame.url.includes('.js'))continue;
     const key=frame.url.split('/').pop().split('?')[0]+':'+(frame.lineNumber+1)+' '+frame.functionName;
     if(!seen.has(key))cpu[key]=(cpu[key]||0)+1;
     seen.add(key);
    }
   }
   log.cpu=Object.entries(cpu).sort((a,b)=>b[1]-a[1]).slice(0,35);
  }
  assert.equal(log.carCount,size);assert(log.gate>0);
  const companyCalls=log.operations.filter(op=>op.key==='snote_login_company').length;
  const legacyMemberCalls=log.operations.filter(op=>op.key.startsWith('zc_members.')).length;
  assert.equal(companyCalls,1,'A single authenticated RPC should prepare the company');
  assert.equal(legacyMemberCalls,0,'Successful login should not repeat legacy membership reads');
  const item={app,width,latency,size,companyCalls,legacyMemberCalls,...log};
  assert.equal(log.operations.filter(op=>op.key==='image'&&op.start<log.gate).length,0);
  runs.push(item);fs.writeFileSync(out,JSON.stringify(runs,null,2));
  console.log(app,width,latency,size,log.gate,log.dashboard,log.frame,{companyCalls,legacyMemberCalls});
  await f.finish();
 }catch(e){
  console.log('Failed',app,await p.evaluate(()=>({screen:route,gate:document.getElementById('zc-cloud-gate').hidden,auth:__normalState.ready,log:__loginTiming})),f.errors);throw e;
 }finally{await f.context.close();}
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',args:['--host-resolver-rules=MAP * ~NOTFOUND','--disable-background-networking']});
 try{
  const scenarios=trace?[[1440,150,150]]:[[1440,0,1],[1440,150,1],[1440,150,150],[390,150,150]];
  for(let trial=0;trial<repeat;trial++)for(const [width,delay,count] of scenarios)for(const dir of sites){
   await sample(browser,dir,width,delay,count);
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e.stack||e);process.exitCode=1;});
