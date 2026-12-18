'use strict';
// Execute the shipped loader/helper in an isolated VM. Only the dynamic-import
// and stylesheet completion transports are replaced; routing, scope, state and retry logic are real.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const ROOT=path.resolve(__dirname,'..'),SOURCE=fs.readFileSync(path.join(ROOT,'assets/feature-loader.js'),'utf8');
// Results go to a temporary folder unless a local audit folder is given (was a developer-PC path).
const OUT=process.env.SNOTE_ROUTE_FEATURE_UNIT_DIR||path.join(require('node:os').tmpdir(),'snote-route-feature-unit');
// The cache-busting version comes from the shipped loader, so a release bump does not break this test.
const CUSTOMER_LIST=/customer-list\.js\?v=[0-9.]+/.exec(fs.readFileSync(path.join(__dirname,'../assets/feature-loader.js'),'utf8'))[0];
const IMPORT='import(url.href)';assert.equal(SOURCE.split(IMPORT).length-1,1,'Only the known import transport may be replaced');
const INSTRUMENTED=SOURCE.replace(IMPORT,'__import(url.href)');
const checks=[];
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve;const promise=new Promise(yes=>{resolve=yes;});return{promise,resolve};};
const plain=value=>JSON.parse(JSON.stringify(value));
function fixture({eagerModel=true,domReady=true,fail=()=>false,hold=()=>null}={}){
 const requests=[],executions=[],counts={},listeners=new Map();let ready=domReady?'complete':'loading';
 const styleLinks=[];
 const document={currentScript:{src:'https://route-feature.example/assets/feature-loader.js?v=fixture'},get readyState(){return ready;},addEventListener(name,listener){if(!listeners.has(name))listeners.set(name,new Set());listeners.get(name).add(listener);},removeEventListener(name,listener){listeners.get(name)?.delete(listener);},querySelectorAll:()=>styleLinks,querySelector:()=>null,createElement(tag){assert.equal(tag,'link');const events=new Map();return{dataset:{},sheet:null,addEventListener:(name,callback)=>events.set(name,callback),removeEventListener:name=>events.delete(name),remove(){const index=styleLinks.indexOf(this);if(index>=0)styleLinks.splice(index,1);},loaded(){this.sheet={};events.get('load')?.();}};},head:{append(link){styleLinks.push(link);queueMicrotask(()=>link.loaded());}}};
 const window={document,setTimeout,clearTimeout,queueMicrotask,requestAnimationFrame:callback=>setTimeout(()=>callback(Date.now()),0),cancelAnimationFrame:clearTimeout};
 if(eagerModel)window.SnoteSalesOverviewModel={syntheticEager:true};
 const sandbox={window,document,URL,console,setTimeout,clearTimeout,queueMicrotask};
 const context=vm.createContext(sandbox);
 sandbox.__import=async href=>{
  const url=new URL(href);assert.equal(url.origin,'https://route-feature.example');assert.equal(url.pathname.split('/').slice(0,-1).join('/'),'/assets');
  const file=path.basename(url.pathname);assert(['sales-overview.js','purchase-overview.js','customer-list.js','recycle-bin.js','company-purchase.js','dashboard-news.js','vehicle-list-workflow.js','image-print.js','dealer-forms-client.js','dealer-forms-image.js','forms-spreadsheet-preview.js','dealer-forms.js','company-listings.js'].includes(file),'Only explicit optional route modules may load');
  requests.push(url.pathname+url.search);const wait=hold(file,url);if(wait)await wait;
  if(fail(file,url))throw Error('PRIVATE IMPORT ERROR '+href);
  if(file==='purchase-overview.js')assert(window.SnoteSalesOverviewModel,'Sales model must be available before purchase module execution');
  if(file==='sales-overview.js')window.SnoteSalesOverviewModel={syntheticLoaded:true};
  const globals={'purchase-overview.js':'SnotePurchaseOverviewModel','customer-list.js':'SnoteCustomerList','recycle-bin.js':'SnoteRecycleBin','company-purchase.js':'snoteEnsureCompanyPurchase','dashboard-news.js':'SnoteDashboardNews','vehicle-list-workflow.js':'SnoteVehicleListWorkflow','image-print.js':'SnoteImagePrint','dealer-forms-client.js':'SnoteDealerFormsClient','dealer-forms.js':'SnoteDealerForms','dealer-forms-image.js':'SnoteFormImagePreparation','forms-spreadsheet-preview.js':'SnoteFormsSpreadsheetPreview'};
  if(globals[file])window[globals[file]]={synthetic:true};
  executions.push(file);counts[file]=(counts[file]||0)+1;return Object.freeze({});
 };
 vm.runInContext(INSTRUMENTED,context,{filename:'assets/feature-loader.js'});
 assert.equal(typeof window.SnoteRouteFeatures?.prepare,'function','Shipped route helper must be present');
 return{window,document,requests,executions,counts,prepare:(page,options)=>window.SnoteRouteFeatures.prepare(page,options),ready(){ready='complete';for(const listener of [...listeners.get('DOMContentLoaded')||[]])listener({type:'DOMContentLoaded'});},role(role='dealer',extra={}){return{role,isCurrent:()=>true,...extra};}};
}
const run=(name,work)=>test(name,async()=>{try{await work();checks.push({name,passed:true});}catch(error){checks.push({name,passed:false});throw error;}});
test.after(()=>{fs.mkdirSync(OUT,{recursive:true});fs.writeFileSync(path.join(OUT,'route-feature-loader-unit-results.json'),JSON.stringify({ok:checks.length>0&&checks.every(item=>item.passed),checks,loaderSha256:crypto.createHash('sha256').update(SOURCE).digest('hex'),importTransport:'isolated synthetic function',actualModuleFetches:0,browserExecuted:false,productionRequests:0},null,2)+'\n');});

run('loading the route helper performs no optional import or module execution',async()=>{
 const f=fixture();await tick();assert.deepEqual(f.requests,[]);assert.deepEqual(f.executions,[]);
 assert.equal(await f.prepare('dashboard',f.role()),true);assert.equal(await f.prepare('settings',f.role()),true);assert.deepEqual(f.requests,[]);
});
run('first customer-menu requests share imports and later visits reuse the successful module',async()=>{
 const gate=deferred(),f=fixture({hold:file=>file==='customer-list.js'?gate.promise:null}),states=[];
 const one=f.prepare('users',f.role('dealer',{onState:value=>states.push(plain(value))})),two=f.prepare('users',f.role());await tick();assert.equal(f.requests.length,1);gate.resolve();
 assert.deepEqual(await Promise.all([one,two]),[true,true]);assert.equal(await f.prepare('users',f.role()),true);assert.equal(f.counts['customer-list.js'],1);assert.equal(f.requests.length,1);assert.equal(f.window.SnoteFeatures.loaded('customerList'),true);
 assert.equal(states[0].page,'users');assert.equal(states[0].status,'loading');assert.equal(states.at(-1).status,'ready');
});
run('a failed first menu import exposes a fixed error and retries only that failed file',async()=>{
 let failures=1;const f=fixture({fail:file=>file==='customer-list.js'&&failures-->0}),states=[];
 const options=f.role('dealer',{onState:value=>states.push(plain(value))});
 await assert.rejects(()=>f.prepare('users',options),error=>error.code==='ROUTE_FEATURE_LOAD_FAILED'&&!/PRIVATE|https?:/u.test(error.message));
 assert.equal(states.at(-1).status,'error');assert.equal(states.at(-1).code,'ROUTE_FEATURE_LOAD_FAILED');
 assert.equal(await f.prepare('users',options),true);assert.equal(states.at(-1).status,'ready');assert.equal(f.counts['customer-list.js'],1);
 assert.deepEqual(f.requests,['/assets/'+CUSTOMER_LIST,'/assets/'+CUSTOMER_LIST+'&snote_retry=1']);
});
run('an already stale actor or route starts no import and emits no loading state',async()=>{
 const f=fixture(),states=[];assert.equal(await f.prepare('users',f.role('dealer',{isCurrent:()=>false,onState:value=>states.push(value)})),false);assert.deepEqual(f.requests,[]);assert.deepEqual(states,[]);
});
run('a late successful import cannot notify ready or rebuild a different account or menu',async()=>{
 let current=true,rebuilds=0;const gate=deferred(),f=fixture({hold:file=>file==='customer-list.js'?gate.promise:null}),states=[];
 const task=f.prepare('users',f.role('dealer',{isCurrent:()=>current,onState:value=>states.push(plain(value))})).then(ready=>{if(ready)rebuilds++;return ready;});await tick();assert.equal(f.requests.length,1);current=false;gate.resolve();
 assert.equal(await task,false);assert.equal(rebuilds,0);assert.deepEqual(states.map(value=>value.status),['loading']);
});
run('a failed import after scope replacement stays silent and returns stale instead of throwing a current-menu error',async()=>{
 let current=true;const gate=deferred(),f=fixture({hold:()=>gate.promise,fail:()=>true}),states=[];
 const task=f.prepare('recycle',f.role('dealer',{isCurrent:()=>current,onState:value=>states.push(plain(value))}));await tick();current=false;gate.resolve();assert.equal(await task,false);assert.deepEqual(states.map(value=>value.status),['loading']);
});
run('accountant first dashboard prepares company vehicles before rendering and never requests news',async()=>{
 const f=fixture();assert.equal(await f.prepare('dashboard',f.role('accountant',{auxiliary:true})),true);assert.deepEqual(f.executions,['company-purchase.js']);
 assert.equal(await f.prepare('dashboard',f.role('accountant')),true);assert.equal(f.counts['company-purchase.js'],1);assert(!f.requests.some(value=>value.includes('dashboard-news')));
});
run('accountant purchase-menu preparation orders company prerequisite before purchase UI',async()=>{
 const f=fixture();assert.equal(await f.prepare('buy',f.role('accountant')),true);assert.deepEqual(f.executions,['company-purchase.js','vehicle-list-workflow.js','purchase-overview.js']);assert(!f.requests.some(value=>value.includes('sales-overview.js')));
});
run('explicit company-purchase route prepares its existing module for ordinary authorized roles',async()=>{
 const f=fixture();assert.equal(await f.prepare('companyBuy',f.role('admin')),true);assert.deepEqual(f.executions,['company-purchase.js','vehicle-list-workflow.js']);assert.equal(await f.prepare('companyBuy',f.role('admin')),true);assert.equal(f.counts['company-purchase.js'],1);assert.equal(f.counts['vehicle-list-workflow.js'],1);
});
run('purchase preparation falls back to the sales model before its dependent UI when no eager model exists',async()=>{
 const f=fixture({eagerModel:false});assert.equal(await f.prepare('buy',f.role()),true);assert.deepEqual(f.executions,['vehicle-list-workflow.js','sales-overview.js','purchase-overview.js']);assert.equal(f.counts['sales-overview.js'],1);
});
run('purchase preparation waits for deferred eager scripts before deciding whether model fallback is needed',async()=>{
 const f=fixture({eagerModel:false,domReady:false});const task=f.prepare('buy',f.role());await tick();assert.deepEqual(f.executions,['vehicle-list-workflow.js']);assert(!f.requests.some(value=>value.includes('sales-overview')||value.includes('purchase-overview')));
 f.window.SnoteSalesOverviewModel={syntheticLateEager:true};f.ready();assert.equal(await task,true);assert.deepEqual(f.executions,['vehicle-list-workflow.js','purchase-overview.js']);
});
run('a successfully prepared accountant prerequisite is reused after a dependent UI import fails',async()=>{
 let failures=1;const f=fixture({fail:file=>file==='purchase-overview.js'&&failures-->0});
 await assert.rejects(()=>f.prepare('buy',f.role('accountant')),error=>error.code==='ROUTE_FEATURE_LOAD_FAILED');assert.equal(f.counts['company-purchase.js'],1);
 assert.equal(await f.prepare('buy',f.role('accountant')),true);assert.equal(f.counts['company-purchase.js'],1);assert.equal(f.counts['vehicle-list-workflow.js'],1);assert.equal(f.counts['purchase-overview.js'],1);
 assert.equal(f.requests.filter(value=>value.includes('company-purchase')).length,1);assert.equal(f.requests.filter(value=>value.includes('vehicle-list-workflow')).length,1);assert.equal(f.requests.filter(value=>value.includes('purchase-overview')).length,2);
});
run('news stays absent while auxiliary content is closed and imports only once on a current opening',async()=>{
 const f=fixture();assert.equal(await f.prepare('dashboard',f.role()),true);assert.deepEqual(f.requests,[]);
 assert.equal(await f.prepare('dashboard',f.role('dealer',{auxiliary:true})),true);assert.deepEqual(f.executions,['dashboard-news.js']);
 assert.equal(await f.prepare('dashboard',f.role('dealer',{auxiliary:true})),true);assert.equal(f.counts['dashboard-news.js'],1);
});
run('invalid routes and absent scope guards cannot introduce arbitrary imports',async()=>{
 const f=fixture();for(const page of ['../untrusted','https://foreign.invalid/tool.js','']){try{assert.notEqual(await f.prepare(page,f.role()),true);}catch(error){assert(error);}}
 try{assert.notEqual(await f.prepare('users',{}),true);}catch(error){assert(error);}assert.deepEqual(f.requests,[]);
});
run('a presentation callback exception does not break loading or alter readiness',async()=>{
 const f=fixture();assert.equal(await f.prepare('users',f.role('dealer',{onState(){throw Error('SYNTHETIC PRESENTATION FAILURE');}})),true);assert.equal(f.counts['customer-list.js'],1);
});
run('required groups and synchronous readiness inspect state without causing imports',async()=>{
 const f=fixture();assert.deepEqual(plain(f.window.SnoteRouteFeatures.required('buy',{role:'accountant'})),['companyPurchase','listWorkflow','purchaseOverview']);assert.deepEqual(plain(f.window.SnoteRouteFeatures.required('companyBuy',{role:'accountant'})),['companyPurchase','listWorkflow']);
 assert.equal(f.window.SnoteRouteFeatures.ready('dashboard',{role:'dealer'}),true);assert.equal(f.window.SnoteRouteFeatures.ready('users',{role:'dealer'}),false);assert.equal(f.window.SnoteRouteFeatures.ready('buy',{role:'dealer'}),false);assert.equal(f.window.SnoteRouteFeatures.ready('users',{role:'unexpected'}),false);assert.deepEqual(f.requests,[]);
 await f.prepare('users',f.role());assert.equal(f.window.SnoteRouteFeatures.ready('users',{role:'dealer'}),true);assert.equal(f.requests.length,1);
});
run('a completed route emits ready without flashing loading or reimporting its UI',async()=>{
 const f=fixture(),states=[];await f.prepare('recycle',f.role());const before=f.requests.length;
 assert.equal(await f.prepare('recycle',f.role('dealer',{onState:value=>states.push(plain(value))})),true);assert.deepEqual(states.map(value=>value.status),['ready']);assert.equal(f.requests.length,before);
});
run('sell and buy reuse one list-workflow module across repeated route visits',async()=>{
 const f=fixture();assert.equal(await f.prepare('sell',f.role()),true);assert.deepEqual(f.executions,['vehicle-list-workflow.js']);assert.equal(f.window.SnoteRouteFeatures.ready('sell',{role:'dealer'}),true);
 assert.equal(await f.prepare('buy',f.role()),true);assert.deepEqual(f.executions,['vehicle-list-workflow.js','purchase-overview.js']);assert.equal(await f.prepare('sell',f.role()),true);assert.equal(f.counts['vehicle-list-workflow.js'],1);assert.equal(f.counts['purchase-overview.js'],1);
});
run('a stale pending list workflow cannot begin its later purchase dependency or notify readiness',async()=>{
 let current=true;const gate=deferred(),f=fixture({hold:file=>file==='vehicle-list-workflow.js'?gate.promise:null}),states=[];
 const task=f.prepare('buy',f.role('dealer',{isCurrent:()=>current,onState:value=>states.push(plain(value))}));await tick();assert.deepEqual(f.requests,['/assets/vehicle-list-workflow.js?v=2.262']);current=false;gate.resolve();
 assert.equal(await task,false);assert.deepEqual(f.executions,['vehicle-list-workflow.js']);assert(!f.requests.some(value=>value.includes('purchase-overview')||value.includes('sales-overview')));assert.deepEqual(states.map(value=>value.status),['loading']);
});
run('a failed list-workflow prerequisite blocks purchase UI and retries without reloading company preparation',async()=>{
 let failures=1;const f=fixture({fail:file=>file==='vehicle-list-workflow.js'&&failures-->0});
 await assert.rejects(()=>f.prepare('buy',f.role('accountant')),error=>error.code==='ROUTE_FEATURE_LOAD_FAILED');assert.deepEqual(f.executions,['company-purchase.js']);assert(!f.requests.some(value=>value.includes('purchase-overview')));
 assert.equal(await f.prepare('buy',f.role('accountant')),true);assert.deepEqual(f.executions,['company-purchase.js','vehicle-list-workflow.js','purchase-overview.js']);assert.equal(f.counts['company-purchase.js'],1);assert.deepEqual(f.requests.filter(value=>value.includes('vehicle-list-workflow')),['/assets/vehicle-list-workflow.js?v=2.262','/assets/vehicle-list-workflow.js?v=2.262&snote_retry=1']);
});

run('shared forms prepare once for every workspace role and keep company preparation for accountants',async()=>{
 for(const role of ['dealer','admin','accountant']){
  const f=fixture();assert.equal(await f.prepare('dealerForms',f.role(role)),true);
  assert.deepEqual(f.executions,role==='accountant'?['company-purchase.js','image-print.js','dealer-forms-client.js','dealer-forms-image.js','forms-spreadsheet-preview.js','dealer-forms.js']:['image-print.js','dealer-forms-client.js','dealer-forms-image.js','forms-spreadsheet-preview.js','dealer-forms.js']);
  assert.equal(await f.prepare('dealerForms',f.role(role)),true);assert.equal(f.counts['dealer-forms.js'],1);assert.equal(f.window.SnoteRouteFeatures.ready('dealerForms',{role}),true);
 }
});
run('stale forms preparation never reaches the next route dependency',async()=>{
 let current=true;const gate=deferred(),f=fixture({hold:file=>file==='company-purchase.js'?gate.promise:null});
 const task=f.prepare('dealerForms',f.role('accountant',{isCurrent:()=>current}));await tick();current=false;gate.resolve();
 assert.equal(await task,false);assert.deepEqual(f.executions,['company-purchase.js']);assert.equal(f.counts['dealer-forms.js'],undefined);
});

run('same-company listings load only their isolated view and reuse it on every workspace role',async()=>{
 for(const role of ['dealer','admin','accountant']){
  const f=fixture();assert.equal(f.window.SnoteRouteFeatures.ready('companyListings',{role}),false);assert.deepEqual(f.requests,[]);
  assert.equal(await f.prepare('companyListings',f.role(role)),true);
  assert.deepEqual(f.executions,role==='accountant'?['company-purchase.js','company-listings.js']:['company-listings.js']);
  assert(f.document.querySelectorAll().some(link=>link.href.includes('/assets/company-listings.css?v=2.385')));
  assert.equal(f.requests.some(url=>/dealer-forms|vehicle-image-viewer|list-workflow/.test(url)),false);
  assert.equal(await f.prepare('companyListings',f.role(role)),true);assert.equal(f.counts['company-listings.js'],1);
 }
});
run('a pending company listing view cannot report ready for a replaced navigation context',async()=>{
 let current=true;const gate=deferred(),states=[],f=fixture({hold:file=>file==='company-listings.js'?gate.promise:null});
 const task=f.prepare('companyListings',f.role('dealer',{isCurrent:()=>current,onState:value=>states.push(plain(value))}));
 await tick();current=false;gate.resolve();assert.equal(await task,false);assert.deepEqual(states.map(value=>value.status),['loading']);
});
