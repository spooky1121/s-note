'use strict';
// Actual lightweight entry source with synthetic feature loading and scoped DOM.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('./encar/node_modules/jsdom');
const source=fs.readFileSync(path.join(__dirname,'../assets/purchase-confirmation-entry.js'),'utf8');
function deferred(){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};}
function fixture({route='buy',role='dealer',legacy=false}={}){
 const dom=new JSDOM('<body><div id="snote-vehicle-view-toolbar"></div><main id="alt-content">'+(legacy?'<section id="snote-customer-view">기존 고객</section>':'')+'</main></body>',{url:'https://s-note.example/',runScripts:'outside-only'}),w=dom.window,f={dom,w,calls:{loads:[],opens:0,mounts:[],resets:0,toasts:[],bubbles:0},allowed:true,load:null};
 w.currentUser={username:'synthetic-A',role};w.route=route;w.zc86Cloud={ready:true};f.scope={companyId:'synthetic-company',userId:'synthetic-A'};
 f.bridge={context:()=>f.scope,current:scope=>f.allowed&&scope===f.scope};w.snoteRecycleBinBridge=f.bridge;w.toast=value=>f.calls.toasts.push(value);
 f.feature={open(){f.calls.opens++;return true;},mountCustomers(options){f.calls.mounts.push(options);if(!options.isCurrent())return false;const row=w.document.createElement('section');row.dataset.fixtureCustomers='';options.host.append(row);return true;},reset(){f.calls.resets++;w.document.querySelectorAll('[data-fixture-customers]').forEach(el=>el.remove());}};
 w.SnoteFeatures={load:async name=>{f.calls.loads.push(name);if(f.load)return f.load(name);w.SnotePurchaseConfirmation=f.feature;}};
 w.document.addEventListener('click',()=>f.calls.bubbles++);
 f.q=selector=>w.document.querySelector(selector);f.button=()=>f.q('#snote-purchase-confirmation-open');f.host=()=>f.q('#alt-content');
 f.flush=async()=>{for(let i=0;i<10;i++)await Promise.resolve();await new Promise(resolve=>setImmediate(resolve));};
 f.dispatch=type=>w.dispatchEvent(new w.Event(type));f.changeRoute=next=>{w.route=next;f.dispatch('snote:route-changed');};
 f.forceClick=()=>f.button().dispatchEvent(new w.MouseEvent('click',{bubbles:true,cancelable:true}));
 f.close=()=>w.close();w.eval(source);f.entry=w.SnotePurchaseConfirmationEntry;return f;
}
test('startup and repeated presentation refresh mount one lightweight button without loading the dealer feature',async()=>{
 const f=fixture();try{await f.flush();const button=f.button(),entry=f.entry;assert(button);assert.equal(button.hidden,false);assert.equal(button.disabled,false);assert.match(button.getAttribute('aria-label'),/매입 확인 문자/);assert.equal(button.querySelectorAll('svg').length,1);
  for(let i=0;i<12;i++)f.entry.refresh();f.w.eval(source);await f.flush();assert.equal(f.w.SnotePurchaseConfirmationEntry,entry);assert.equal(f.button(),button);assert.equal(f.w.document.querySelectorAll('#snote-purchase-confirmation-open').length,1);assert.deepEqual(f.calls.loads,[]);assert.equal(f.calls.opens,0);
  const replacement=f.w.document.createElement('div');replacement.id='snote-vehicle-view-toolbar';f.q('#snote-vehicle-view-toolbar').replaceWith(replacement);f.entry.refresh();assert.equal(f.button(),button);assert.equal(button.parentElement,replacement);assert.deepEqual(f.calls.loads,[]);
 }finally{f.close();}
});
test('only an authenticated dealer or admin in buy can invoke the phone entry, including forced clicks',async()=>{
 for(const setup of [{role:'accountant'},{role:'operator'},{route:'sell'},{route:'users'},{route:'dashboard'},{cloud:false},{scope:false},{bridgeThrows:true},{currentThrows:true}]){
  const f=fixture(setup);try{if(setup.cloud===false)f.w.zc86Cloud.ready=false;if(setup.scope===false)f.allowed=false;if(setup.bridgeThrows)f.bridge.context=()=>{throw Error('Synthetic context unavailable');};if(setup.currentThrows)f.bridge.current=()=>{throw Error('Synthetic scope changed');};f.entry.refresh();f.forceClick();await f.flush();assert.equal(f.button().disabled,true,JSON.stringify(setup));assert.equal(f.button().getAttribute('aria-disabled'),'true');assert.deepEqual(f.calls.loads,[]);assert.equal(f.calls.opens,0);}finally{f.close();}
 }
 const f=fixture({role:'admin'});try{f.button().click();await f.flush();assert.deepEqual(f.calls.loads,['purchaseConfirmation']);assert.equal(f.calls.opens,1);}finally{f.close();}
});
test('one pending phone click loads lazily once and does not bubble into the dealer delegated opener',async()=>{
 const f=fixture(),gate=deferred();try{f.load=async()=>{await gate.promise;f.w.SnotePurchaseConfirmation=f.feature;};f.forceClick();f.forceClick();assert.equal(f.calls.loads.length,1);assert.equal(f.button().disabled,true);assert.equal(f.button().getAttribute('aria-busy'),'true');assert.equal(f.calls.opens,0);assert.equal(f.calls.bubbles,0);
  gate.resolve();await f.flush();assert.equal(f.calls.opens,1);assert.equal(f.button().disabled,false);assert.equal(f.button().getAttribute('aria-busy'),'false');f.button().click();await f.flush();assert.equal(f.calls.opens,2);assert.equal(f.calls.loads.length,1,'A loaded feature is reused');assert.equal(f.calls.bubbles,0);
 }finally{f.close();}
});
test('route or account and permission changes during lazy loading cannot open a stale sender',async()=>{
 const changes=[f=>f.changeRoute('sell'),f=>{f.w.currentUser={username:'synthetic-B',role:'dealer'};f.dispatch('snote:auth-reset');},f=>{f.w.currentUser.role='accountant';f.entry.refresh();},f=>{f.allowed=false;f.entry.refresh();},f=>{f.w.zc86Cloud={ready:true};f.entry.refresh();},f=>{f.w.snoteRecycleBinBridge={...f.bridge};f.entry.refresh();}];
 for(const change of changes){const f=fixture(),gate=deferred();try{f.load=async()=>{await gate.promise;f.w.SnotePurchaseConfirmation=f.feature;};f.button().click();change(f);gate.resolve();await f.flush();assert.equal(f.calls.opens,0);assert.equal(f.button().getAttribute('aria-busy'),'false');assert.deepEqual(f.calls.toasts,[]);}finally{f.close();}}
});
test('an earlier job finally cannot release the busy flag owned by a newer route visit',async()=>{
 const f=fixture(),old=deferred(),next=deferred();try{let count=0;f.load=async()=>{await(++count===1?old.promise:next.promise);f.w.SnotePurchaseConfirmation=f.feature;};f.button().click();f.changeRoute('sell');f.changeRoute('buy');f.button().click();assert.equal(f.calls.loads.length,2);assert.equal(f.button().getAttribute('aria-busy'),'true');old.resolve();await f.flush();assert.equal(f.calls.opens,0);assert.equal(f.button().disabled,true);assert.equal(f.button().getAttribute('aria-busy'),'true');next.resolve();await f.flush();assert.equal(f.calls.opens,1);assert.equal(f.button().disabled,false);assert.equal(f.button().getAttribute('aria-busy'),'false');}finally{f.close();}
});
test('loading failure gives current users one retryable message and suppresses stale errors',async()=>{
 const f=fixture();try{f.load=async()=>{throw Error('Synthetic loader failure');};f.button().click();await f.flush();assert.equal(f.calls.toasts.length,1);assert.equal(f.button().disabled,false);f.load=null;f.button().click();await f.flush();assert.equal(f.calls.opens,1);assert.equal(f.calls.loads.length,2);}finally{f.close();}
 const stale=fixture(),gate=deferred();try{stale.load=()=>gate.promise;stale.button().click();stale.changeRoute('sell');gate.reject(Error('Late failure'));await stale.flush();assert.deepEqual(stale.calls.toasts,[]);assert.equal(stale.calls.opens,0);}finally{stale.close();}
});
test('customer mounting loads only for a connected users host and a current scope',async()=>{
 for(const setup of [{route:'buy'},{route:'users',role:'accountant'},{route:'users',cloud:false},{route:'users',scope:false},{route:'users',contextThrows:true},{route:'users',callback:false},{route:'users',detached:true}]){
  const f=fixture(setup);try{if(setup.cloud===false)f.w.zc86Cloud.ready=false;if(setup.scope===false)f.allowed=false;if(setup.contextThrows)f.bridge.context=()=>{throw Error('Synthetic unavailable');};const host=f.host();if(setup.detached)host.remove();const result=await f.entry.mountCustomers({host,isCurrent:()=>setup.callback!==false});assert.equal(result,false);assert.deepEqual(f.calls.loads,[]);assert.equal(f.calls.mounts.length,0);assert.equal(host.querySelector('#snote-purchase-customers-load-error'),null);}finally{f.close();}
 }
 const f=fixture({route:'users'});try{const host=f.host(),legacy=f.w.document.createElement('section');host.append(legacy);assert.equal(await f.entry.mountCustomers({host,isCurrent:()=>true,legacyRoot:legacy}),true);assert.equal(f.calls.loads.length,1);assert.equal(f.calls.mounts[0].host,host);assert.equal(f.calls.mounts[0].legacyRoot,legacy);assert.equal(f.calls.mounts[0].isCurrent(),true);assert.equal(host.querySelectorAll('[data-fixture-customers]').length,1);f.changeRoute('buy');assert.equal(f.calls.mounts[0].isCurrent(),false);assert.equal(host.querySelectorAll('[data-fixture-customers]').length,0);}finally{f.close();}
});
test('a late customer loader cannot mount or append an error after route, host or caller scope changes',async()=>{
 const changes=[f=>f.changeRoute('buy'),f=>f.host().remove(),f=>{f.allowed=false;},f=>{f.w.currentUser={username:'synthetic-B',role:'dealer'};},f=>{f.guard=false;}];
 for(const fail of [false,true])for(const change of changes){const f=fixture({route:'users'}),gate=deferred();try{const host=f.host();f.guard=true;f.load=async()=>{await gate.promise;f.w.SnotePurchaseConfirmation=f.feature;};const pending=f.entry.mountCustomers({host,isCurrent:()=>f.guard});change(f);if(fail)gate.reject(Error('Late synthetic failure'));else gate.resolve();assert.equal(await pending,false);assert.equal(f.calls.mounts.length,0);assert.equal(host.querySelector('#snote-purchase-customers-load-error'),null);assert.equal(host.querySelector('[data-fixture-customers]'),null);}finally{f.close();}}
});
test('concurrent calls for the current customer list share one inflight mount', async()=>{
 const f=fixture({route:'users'}),pending=deferred();try{
  f.load=async()=>{await pending.promise;f.w.SnotePurchaseConfirmation=f.feature;};
  const options={host:f.host(),isCurrent:()=>true};
  const first=f.entry.mountCustomers(options),second=f.entry.mountCustomers(options);
  pending.resolve();assert.deepEqual(await Promise.all([first,second]),[true,true]);
  assert.equal(f.calls.loads.length,1);assert.equal(f.calls.mounts.length,1);
  assert.equal(f.host().querySelectorAll('[data-fixture-customers]').length,1);
 }finally{f.close();}
});
test('only the newest customer mount owns a host and its retry notice',async()=>{
 const f=fixture({route:'users'}),old=deferred(),next=deferred();try{let count=0,firstCurrent=true;f.load=async()=>{await(++count===1?old.promise:next.promise);f.w.SnotePurchaseConfirmation=f.feature;};const host=f.host(),first=f.entry.mountCustomers({host,isCurrent:()=>firstCurrent});firstCurrent=false;const second=f.entry.mountCustomers({host,isCurrent:()=>true});old.reject(Error('Obsolete load failure'));assert.equal(await first,false);assert.equal(host.querySelector('#snote-purchase-customers-load-error'),null);next.resolve();assert.equal(await second,true);assert.equal(f.calls.mounts.length,1);assert.equal(host.querySelectorAll('[data-fixture-customers]').length,1);}finally{f.close();}
 const retry=fixture({route:'users'});try{retry.load=async()=>{throw Error('Synthetic load failure');};const host=retry.host();assert.equal(await retry.entry.mountCustomers({host,isCurrent:()=>true}),false);assert.equal(host.querySelectorAll('#snote-purchase-customers-load-error').length,1);assert.equal(host.querySelector('[role=status]').textContent,'매입 고객을 불러오지 못했습니다.');retry.load=null;host.querySelector('#snote-purchase-customers-load-error button').click();await retry.flush();assert.equal(host.querySelector('#snote-purchase-customers-load-error'),null);assert.equal(host.querySelectorAll('[data-fixture-customers]').length,1);}finally{retry.close();}
});
test('auth and page reset release entry state and invoke loaded feature cleanup without loading it',async()=>{
 for(const type of ['snote:auth-reset','pagehide']){const f=fixture();try{f.w.SnotePurchaseConfirmation=f.feature;f.dispatch(type);await f.flush();assert.equal(f.calls.resets,1);assert.deepEqual(f.calls.loads,[]);assert.equal(f.button().getAttribute('aria-busy'),'false');assert.equal(f.button().disabled,false);}finally{f.close();}}
});
