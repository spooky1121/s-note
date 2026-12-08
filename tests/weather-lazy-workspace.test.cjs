'use strict';
// Real weather controller with a minimal DOM/clock and synthetic first-party
// responses. No browser, Auth service, production database or KMA request.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const SOURCE=fs.readFileSync(path.join(__dirname,'../assets/workspace-refine.js'),'utf8');
const flush=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
function target(base={}){const listeners=new Map();return Object.assign(base,{addEventListener(name,fn){if(!listeners.has(name))listeners.set(name,new Set());listeners.get(name).add(fn);},dispatchEvent(event){for(const fn of listeners.get(event.type)||[])fn(event);}});}
function fixture({role='dealer',card=false,mobile=null}={}){
 let now=Date.parse('2027-03-15T00:00:00Z'),serial=0,online=true,visible=true,workspace=true,contained=true,mobileMatches=mobile===true;const timers=new Map(),calls=[],pending=[];
 const media=target({get matches(){return mobileMatches;}});
 const actor={username:'synthetic-'+role,role},icon={innerHTML:''},temp={textContent:'—°'},attrs=new Map(),status=target({className:'snote-weather-live',textContent:'',setAttribute(){},classList:{contains:name=>name==='snote-weather-live'}});
 const weather=target({tagName:'BUTTON',dataset:{},nextElementSibling:status,querySelector(selector){return selector==='[data-weather-icon]'?icon:temp;},setAttribute(k,v){attrs.set(k,v);},removeAttribute(k){attrs.delete(k);},hasAttribute:k=>attrs.has(k),insertAdjacentElement(){throw Error('Existing live-region should be reused');}});
 const host={isConnected:true,hidden:false,dataset:card?{weatherPresentation:'card'}:{},contains:node=>node===weather||node===status},panel={isConnected:true,open:false,contains:node=>node===host},home={isConnected:true,hidden:false,contains:node=>node===host&&contained};
 const doc=target({get visibilityState(){return visible?'visible':'hidden';},getElementById(id){return({'snote-weather':weather,'snote-home-weather':host,'snote-home-auxiliary':panel,'snote-dashboard-home':home})[id]||null;},createElement(){throw Error('The current weather live-region must not be duplicated');}});
 class ClockDate extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
 const window=target({document:doc,snoteWorkspaceVisible:()=>workspace});
 window.snoteHomeDashboardBridge={current:key=>key==='synthetic-key'&&workspace};
 const sandbox={window,document:doc,navigator:{get onLine(){return online;}},currentUser:actor,route:'dashboard',Date:ClockDate,AbortController,console,setTimeout(fn,delay){const id=++serial;timers.set(id,{at:now+delay,fn});return id;},clearTimeout:id=>timers.delete(id),addEventListener:window.addEventListener.bind(window),fetch(url,options){calls.push({url,options});return new Promise((resolve,reject)=>pending.push({resolve,reject}));}};
 if(mobile!==null)sandbox.matchMedia=query=>{assert.equal(query,'(max-width:760px)');return media;};
 vm.runInNewContext(SOURCE,sandbox,{filename:'assets/workspace-refine.js'});
 const event=(type,detail)=>window.dispatchEvent({type,detail});
 const open=()=>{panel.open=true;event('snote:home-auxiliary-open',{kind:'weather',key:'synthetic-key'});};
 const close=()=>{panel.open=false;event('snote:home-auxiliary-close',{kind:'weather',key:'synthetic-key'});};
 const respond=async(index=0,patch={},ok=true)=>{pending[index].resolve({ok,json:async()=>({ok:true,source:'기상청',region:'합성 지역',temperature:10,code:0,observedAt:new Date(now).toISOString(),...patch})});await flush();};
 async function advance(ms){const end=now+ms;let count=0;for(;;){const next=[...timers].filter(([,v])=>v.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;assert(++count<200,'Timer loop');timers.delete(next[0]);now=next[1].at;next[1].fn();await flush();}now=end;await flush();}
 return{window,document:doc,sandbox,actor,weather,host,panel,home,temp,status,attrs,calls,pending,event,open,close,respond,advance,timers,setMobile(value){assert.notEqual(mobile,null);mobileMatches=value;media.dispatchEvent({type:'change',matches:value});},setContained(value){contained=value;},setOnline(value){online=value;event(value?'online':'offline');},setVisible(value){visible=value;doc.dispatchEvent({type:'visibilitychange'});},setWorkspace(value){workspace=value;},click(){weather.dispatchEvent({type:'click',preventDefault(){}});}};
}
for(const role of ['dealer','accountant','admin'])test(role+' mobile weather stays dormant and a viewport change cancels late data until desktop return',async()=>{
 const f=fixture({role,card:role!=='admin',mobile:true});f.open();f.click();f.event('pageshow');await f.advance(300001);assert.equal(f.calls.length,0);assert.equal(f.timers.size,0,'A mobile weather view cannot schedule polling');
 f.setMobile(false);await flush();assert.equal(f.calls.length,1);assert.equal(f.calls[0].options.signal.aborted,false);
 f.setMobile(true);assert.equal(f.calls[0].options.signal.aborted,true);await f.respond(0,{temperature:49,summary:'거부할 지연 응답'});assert.equal(f.temp.textContent,'—°');assert.equal(f.weather.dataset.summary,undefined);assert.equal(f.timers.size,0);
 f.event('snote:home-dashboard-rendered');f.event('pageshow');f.setOnline(true);f.click();await f.advance(300001);assert.equal(f.calls.length,1);assert.equal(f.timers.size,0,'Neither retries nor refresh timers restart the hidden mobile weather');
 f.setMobile(false);await flush();assert.equal(f.calls.length,2,'An existing desktop card or explicitly open auxiliary resumes after the viewport returns');await f.respond(1);assert.equal(f.weather.dataset.state,'ready');assert.equal(f.temp.textContent,'10°');
});
test('initial page, authentication, pageshow, route events and manual hidden clicks never activate weather',async()=>{
 const f=fixture();assert.equal(f.weather.dataset.state,'idle');assert.equal(f.calls.length,0);f.event('pageshow');f.event('snote:home-dashboard-rendered');f.event('snote:route-changed');f.event('snote:scheduler-context-changed');f.click();await f.advance(60*60000);assert.equal(f.calls.length,0);assert.equal(f.timers.size,0);
});
test('only explicit current authenticated weather auxiliary opens the first existing refresh request',async()=>{
 const f=fixture();f.panel.open=true;f.event('snote:home-auxiliary-open',{kind:'news',key:'synthetic-key'});assert.equal(f.calls.length,0);f.setWorkspace(false);f.open();assert.equal(f.calls.length,0);f.setWorkspace(true);f.event('snote:home-auxiliary-open',{kind:'weather',key:'foreign-key'});assert.equal(f.calls.length,0);
 f.open();assert.equal(f.calls.length,1);assert.equal(f.calls[0].url,'/api/weather?refresh=1');assert.equal(f.calls[0].options.cache,'no-store');assert.equal(f.calls[0].options.credentials,'omit');await f.respond();assert.equal(f.weather.dataset.state,'ready');assert.equal(f.temp.textContent,'10°');
});
test('five-minute refresh remains single-flight while open and a closed auxiliary has no polling timers',async()=>{
 const f=fixture();f.open();f.open();f.click();assert.equal(f.calls.length,1);await f.respond();await f.advance(300000);assert.equal(f.calls.length,2);assert.equal(f.calls[1].url,'/api/weather');await f.respond(1);f.close();await f.advance(3600000);assert.equal(f.calls.length,2);assert.equal(f.timers.size,0);f.open();assert.equal(f.calls.length,3);
});
test('closing aborts a held response and reopening a current cached observation does not refetch early',async()=>{
 const f=fixture();f.open();f.close();assert.equal(f.calls[0].options.signal.aborted,true);await f.respond(0,{temperature:29});assert.notEqual(f.temp.textContent,'29°');assert.equal(f.timers.size,0);f.open();await flush();assert.equal(f.calls.length,2);await f.respond(1);f.close();await f.advance(1000);f.open();assert.equal(f.calls.length,2);assert.equal(f.temp.textContent,'10°');
});
test('logout and user replacement suppress late observations and require another explicit open',async()=>{
 for(const kind of ['auth-reset','actor-change']){const f=fixture();f.open();if(kind==='auth-reset'){f.sandbox.currentUser=null;f.event('snote:auth-reset');}else{f.sandbox.currentUser={username:'another-dealer',role:'dealer'};f.event('snote:home-dashboard-rendered');}await f.respond(0,{temperature:39});assert.equal(f.temp.textContent,'—°');assert.equal(f.weather.dataset.state,'idle');assert.equal(f.timers.size,0);f.event('pageshow');f.setOnline(true);await f.advance(600000);assert.equal(f.calls.length,1);}
});
test('route leave and disconnected/closed hosts abort work and stop background retries',async()=>{
 const f=fixture();f.open();f.sandbox.route='buy';f.event('snote:route-changed');await f.respond(0,{temperature:31});assert.equal(f.temp.textContent,'—°');assert.equal(f.timers.size,0);f.sandbox.route='dashboard';f.event('snote:home-dashboard-rendered');await f.advance(600000);assert.equal(f.calls.length,1);f.open();await f.respond(1);f.host.hidden=true;f.event('snote:home-dashboard-rendered');await f.advance(600000);assert.equal(f.calls.length,2);assert.equal(f.timers.size,0);
});
test('same-key dashboard rerender preserves open state and does not trigger an extra immediate request',async()=>{
 const f=fixture();f.open();await f.respond();f.event('snote:home-dashboard-rendered');f.event('snote:home-dashboard-rendered');assert.equal(f.calls.length,1);assert.equal(f.temp.textContent,'10°');await f.advance(300000);assert.equal(f.calls.length,2);
});
test('manual refresh still debounces and failures retry only while explicitly open',async()=>{
 const f=fixture();f.open();await f.respond();f.click();assert.equal(f.calls.length,1);await f.advance(751);f.click();assert.equal(f.calls.length,2);assert.equal(f.calls[1].url,'/api/weather?refresh=1');await f.respond(1,{},false);assert.equal(f.weather.dataset.state,'stale');f.close();await f.advance(30000);assert.equal(f.calls.length,2);f.open();assert.equal(f.calls.length,3);
});
test('hidden tabs, offline and pagehide pause an opened weather view and never activate a closed one',async()=>{
 const f=fixture();f.setOnline(false);f.open();assert.equal(f.calls.length,0);f.setOnline(true);assert.equal(f.calls.length,1);await f.respond();f.setVisible(false);await f.advance(600000);assert.equal(f.calls.length,1);f.setVisible(true);assert.equal(f.calls.length,2);await f.respond(1);f.event('pagehide');await f.advance(600000);assert.equal(f.calls.length,2);f.event('pageshow');assert.equal(f.calls.length,3);f.close();await flush();f.event('pageshow');f.setOnline(true);await f.advance(600000);assert.equal(f.calls.length,3);
});
test('observation validation, non-regression and twelve-second deadline keep existing weather safety',async()=>{
 const f=fixture();f.open();await f.respond(0,{source:'different provider'});assert.equal(f.weather.dataset.state,'unavailable');await f.advance(30000);assert.equal(f.calls.length,2);await f.respond(1);await f.advance(751);f.click();await f.respond(2,{observedAt:new Date(Date.parse('2027-03-14T23:59:00Z')).toISOString(),temperature:49});assert.notEqual(f.temp.textContent,'49°');assert.equal(f.weather.dataset.state,'stale');f.close();f.open();assert.equal(f.calls.length,4);await f.advance(12000);assert.equal(f.calls[3].options.signal.aborted,true);assert.equal(f.attrs.has('aria-busy'),false);
});
for(const role of ['dealer','accountant'])test(role+' standalone weather waits for its explicit visible-card event and keeps one current request',async()=>{
 const f=fixture({role,card:true});assert.equal(f.panel.open,false);f.event('snote:home-dashboard-rendered');f.event('pageshow');f.click();await f.advance(600000);assert.equal(f.calls.length,0);
 f.event('snote:home-auxiliary-open',{kind:'weather',key:'synthetic-key'});assert.equal(f.calls.length,1);assert.equal(f.panel.open,false);f.event('snote:home-auxiliary-open',{kind:'weather',key:'synthetic-key'});f.event('snote:home-dashboard-rendered');assert.equal(f.calls.length,1);
 await f.respond(0,{summary:'구름 조금'});assert.equal(f.weather.dataset.summary,'구름 조금');assert.equal(f.weather.dataset.region,'합성 지역');assert.equal(f.weather.nextElementSibling,f.status);assert.equal(f.weather.dataset.state,'ready');
 f.event('snote:home-dashboard-rendered');f.event('snote:home-auxiliary-open',{kind:'weather',key:'synthetic-key'});assert.equal(f.calls.length,1);await f.advance(300000);assert.equal(f.calls.length,2);assert.equal(f.calls[1].url,'/api/weather');
});
test('standalone weather fails closed outside a connected current dealer or accountant dashboard',()=>{
 const cases=[f=>f.sandbox.currentUser.role='admin',f=>f.sandbox.currentUser.role='customer',f=>f.sandbox.currentUser=null,f=>f.host.isConnected=false,f=>f.host.hidden=true,f=>f.home.isConnected=false,f=>f.home.hidden=true,f=>f.setContained(false),f=>f.setWorkspace(false),f=>f.sandbox.route='buy'];
 for(const role of ['dealer','accountant'])for(const invalidate of cases){const f=fixture({role,card:true});invalidate(f);f.open();assert.equal(f.calls.length,0);assert.equal(f.timers.size,0);}
 const f=fixture({card:true});f.event('snote:home-auxiliary-open',{kind:'weather',key:'foreign-key'});assert.equal(f.calls.length,0);
});
test('admin keeps the original explicit auxiliary weather path',async()=>{
 for(const role of ['admin']){const f=fixture({role,card:true});f.open();assert.equal(f.calls.length,0);delete f.host.dataset.weatherPresentation;f.open();assert.equal(f.calls.length,1);await f.respond();assert.equal(f.weather.dataset.state,'ready');f.close();assert.equal(f.timers.size,0);}
});
test('standalone offscreen notification aborts a held response and reopening discards its late display',async()=>{
 const f=fixture({card:true});f.open();f.close();assert.equal(f.calls[0].options.signal.aborted,true);await f.respond(0,{temperature:42,summary:'늦은 날씨'});assert.equal(f.temp.textContent,'—°');assert.equal(f.weather.dataset.summary,undefined);assert.equal(f.timers.size,0);
 f.open();assert.equal(f.calls.length,2);await f.respond(1);f.close();await f.advance(1000);f.open();assert.equal(f.calls.length,2);assert.equal(f.temp.textContent,'10°');
});
test('standalone disconnection and hidden dashboard suspend the existing visible-card scope',async()=>{
 for(const invalidate of [f=>f.host.isConnected=false,f=>f.home.hidden=true,f=>f.setContained(false)]){const f=fixture({card:true});f.open();invalidate(f);f.event('snote:home-dashboard-rendered');assert.equal(f.calls[0].options.signal.aborted,true);await f.respond(0,{summary:'연결 해제 뒤 응답'});assert.equal(f.weather.dataset.summary,undefined);await f.advance(600000);assert.equal(f.calls.length,1);assert.equal(f.timers.size,0);}
});
test('standalone actor role and bridge replacements suppress late data and clear display metadata',async()=>{
 for(const invalidate of [f=>f.sandbox.currentUser={username:'other',role:'dealer'},f=>f.actor.role='admin',f=>f.window.snoteHomeDashboardBridge={current:()=>true},f=>{f.sandbox.currentUser=null;f.event('snote:auth-reset');}]){const f=fixture({card:true});f.open();invalidate(f);f.event('snote:home-dashboard-rendered');await f.respond(0,{temperature:49,summary:'이전 계정 날씨'});assert.equal(f.temp.textContent,'—°');assert.equal(f.weather.dataset.region,undefined);assert.equal(f.weather.dataset.summary,undefined);assert.equal(f.weather.dataset.state,'idle');assert.equal(f.timers.size,0);}
});
test('summary metadata uses bounded display text and resets on unavailable or logout',async()=>{
 const f=fixture({card:true});f.open();await f.respond(0,{summary:'  '+ '가'.repeat(130)+'  '});assert.equal(f.weather.dataset.summary.length,120);await f.advance(751);f.click();await f.respond(1,{summary:{untrusted:'object'},code:2});assert.equal(f.weather.dataset.summary,'구름');
 f.sandbox.currentUser=null;f.event('snote:auth-reset');assert.equal(f.weather.dataset.summary,undefined);assert.equal(f.weather.dataset.region,undefined);
 const invalid=fixture({card:true});invalid.open();await invalid.respond(0,{source:'not-kma',summary:'승인되지 않은 값'});assert.equal(invalid.weather.dataset.state,'unavailable');assert.equal(invalid.weather.dataset.summary,undefined);
});
