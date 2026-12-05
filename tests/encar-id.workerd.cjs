'use strict';
// Actual compiled Pages route in native Workers. Every outbound request is
// served by the fixture worker; no live service, account or browser is used.
// NODE_PATH=/path/to/tools/node_modules node tests/encar-id.workerd.cjs <pages-build>
const assert=require('node:assert/strict'),fs=require('node:fs');
const{Miniflare,Response:WorkerResponse,convertV4MiniflareOptions}=require('miniflare');
const ORIGIN='https://native-id-api.example',USER='11111111-1111-4111-8111-111111111111',COMPANY='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const JWT='eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJzeW50aGV0aWMifQ.c2lnbmF0dXJl';
const PLATE='12가3456',ID='43123456',SECOND_PLATE='28오6877',SECOND_ID='43156966',SEARCH_KEY='synthetic-index-key';
const AUTH_ENV={SUPABASE_URL:'https://native-id-auth.supabase.co',SUPABASE_PUBLISHABLE_KEY:'synthetic-public-key'},ENV={...AUTH_ENV,TAVILY_API_KEY:SEARCH_KEY};
const fixture=`
const PLATE=${JSON.stringify(PLATE)},ID=${JSON.stringify(ID)},SECOND_PLATE=${JSON.stringify(SECOND_PLATE)},SECOND_ID=${JSON.stringify(SECOND_ID)};
const DOMAINS=['encar.com','encar.spb.ru','trust-encar.ru','encar.msk.ru','encar.cbg.ru','carsbat.com','deffcars.ru'];
let mode='found',stats;
const reset=()=>{stats={auth:0,members:0,searches:[],nativeChecks:[],browserCalls:0,unexpected:[]};};reset();
const result=(id,plate)=>({url:'https://fem.encar.com/cars/detail/'+id,title:'Synthetic vehicle',content:plate});
export default{async fetch(request){
 const url=new URL(request.url);
 if(url.hostname==='fixture.internal'){
  if(url.pathname==='/reset'){mode=url.searchParams.get('mode')||'found';reset();}
  return Response.json(stats);
 }
 if(url.origin==='https://native-id-auth.supabase.co'){
  if(request.method!=='GET'||request.headers.get('Authorization')!=='Bearer ${JWT}'||request.headers.get('apikey')!=='synthetic-public-key')throw Error('Read-only requesting-account Auth contract');
  if(url.pathname==='/auth/v1/user'){stats.auth++;return mode==='auth_error'?Response.json({error:'PRIVATE_AUTH'},{status:503}):Response.json(mode==='anonymous'?{id:'${USER}',is_anonymous:true}:{id:'${USER}'});}
  if(url.pathname==='/rest/v1/zc_members'){
   stats.members++;if(url.searchParams.get('user_id')!=='eq.${USER}'||url.searchParams.get('active')!=='eq.true'||url.searchParams.get('limit')!=='1'||url.searchParams.get('select')!=='user_id,company_id,role,active')throw Error('Active membership contract');
   return Response.json(mode==='denied'?[]:[{user_id:'${USER}',company_id:'${COMPANY}',role:'dealer',active:true}]);
  }
 }
 if(url.origin==='https://api.tavily.com'){
  if(url.pathname!=='/search'||request.method!=='POST'||request.headers.get('Authorization')!=='Bearer ${SEARCH_KEY}'||request.headers.get('Content-Type')!=='application/json'||request.headers.get('Accept')!=='application/json'||request.headers.has('apikey')||request.headers.has('Cookie'))throw Error('Fixed server-side search contract');
  if(stats.auth<1||stats.members<1)throw Error('Auth and membership precede search');
  const body=await request.json(),plate=mode==='second_plate'?SECOND_PLATE:PLATE;stats.searches.push(body);const n=stats.searches.length;
  if(body.search_depth!=='basic'||body.max_results!==8||body.auto_parameters!==false||body.include_answer!==false||body.include_raw_content!==true)throw Error('Bounded original search contract');
  if(n===1){if(body.query!=='"'+plate+'"'||body.exact_match!==true||body.include_domains!==undefined)throw Error('First query is global quoted full plate');}
  else if(n===2){if(body.query!==plate||body.exact_match!==undefined||JSON.stringify(body.include_domains)!==JSON.stringify(DOMAINS))throw Error('Historical bounded fallback contract');}
  else throw Error('At most two search requests');
  if(mode==='search_auth')return Response.json({detail:'PRIVATE_SEARCH'},{status:401});
  if(mode==='search_rate')return Response.json({detail:'PRIVATE_QUOTA'},{status:429});
  if(mode==='search_error')return Response.json({detail:'PRIVATE_SEARCH'},{status:503});
  if(mode==='search_redirect')return new Response(null,{status:302,headers:{Location:'https://foreign.invalid/private'}});
  if(mode==='search_invalid')return Response.json({results:{private:'PRIVATE_SEARCH'}});
  if(mode==='search_oversize')return new Response('{}',{headers:{'Content-Type':'application/json','Content-Length':'2097153'}});
  if(mode==='concurrent')await new Promise(resolve=>setTimeout(resolve,100));
  if(mode==='empty'||mode==='fallback'&&n===1)return Response.json({results:[]});
  if(mode==='no_candidate')return Response.json({results:[{url:'https://source-fixture.example/not-an-id',content:plate}]});
  if(mode==='ci_found')return Response.json({results:[{url:'https://source-fixture.example/vehicle/opaque',raw_content:'# Synthetic vehicle\\n\\nLicense plate: '+plate+'\\n\\n![Vehicle](https://ci.encar.com/carpicture05/pic4312/'+ID+'_001.jpg?cg=Center&ch=653&cw=1160&impolicy=heightRate&rh=653)\\n![Same vehicle](https://ci.encar.com/carpicture05/pic4312/'+ID+'_002.jpg)\\n'}]});
  if(mode==='ambiguous')return Response.json({results:[result(ID,plate),result(SECOND_ID,plate)]});
  if(mode==='candidate_bound')return Response.json({results:Array.from({length:8},(_,index)=>result(String(Number(ID)+index),plate))});
  return Response.json({results:[result(mode==='second_plate'?SECOND_ID:ID,plate)]});
 }
 if(url.origin==='https://api.encar.com'){
  const match=/^\\/v1\\/readside\\/vehicle\\/([1-9][0-9]{5,11})$/.exec(url.pathname);
  if(!match||url.search!=='?include=MANAGE,SPEC,CONDITION,ADVERTISEMENT'||request.method!=='GET'||request.headers.get('Accept')!=='application/json'||['Authorization','apikey','Cookie','Referer'].some(name=>request.headers.has(name)))throw Error('Fixed public official JSON URL without credentials or page headers');
  if(stats.searches.length<1)throw Error('Native candidates come from search hints');
  const id=match[1];stats.nativeChecks.push(id);if(stats.nativeChecks.length>6||new Set(stats.nativeChecks).size!==stats.nativeChecks.length)throw Error('At most six distinct native checks');
  if(mode==='native_blocked')return Response.json({error:'PRIVATE_NATIVE'},{status:403});
  if(mode==='native_rate')return Response.json({error:'PRIVATE_NATIVE'},{status:429});
  if(mode==='native_unavailable')return Response.json({error:'PRIVATE_NATIVE'},{status:503});
  if(mode==='native_redirect')return new Response(null,{status:302,headers:{Location:'https://foreign.invalid/private'}});
  if(mode==='native_malformed')return new Response('{broken PRIVATE_NATIVE',{headers:{'Content-Type':'application/json'}});
  if(mode==='native_html')return new Response('<html><script id="__NEXT_DATA__">PRIVATE_NATIVE</script></html>',{headers:{'Content-Type':'text/html'}});
  if(mode==='native_oversize')return new Response('{}',{headers:{'Content-Type':'application/json','Content-Length':'524289'}});
  if(mode==='native_stream_oversize')return new Response('x'.repeat(524289),{headers:{'Content-Type':'application/json'}});
  if(mode==='missing_state')return Response.json({});
  if(mode==='candidate_bound')return Response.json({vehicleId:id,vehicleNo:'34나5678',manage:{dummy:false},advertisement:{status:'ADVERTISE'}});
  const data={vehicleId:mode==='id_mismatch'?SECOND_ID:id,vehicleNo:mode==='plate_mismatch'?'34나5678':mode==='second_plate'?SECOND_PLATE:PLATE,manage:{dummy:false,dummyVehicleId:SECOND_ID},advertisement:{status:'ADVERTISE'},vin:'PRIVATE_VIN',contact:{phone:'PRIVATE_PHONE'},marketing:'PRIVATE_MARKETING'};
  if(mode==='numeric_id')data.vehicleId=Number(id);
  if(mode==='dummy')data.manage.dummy=true;
  if(mode==='dummy_missing')delete data.manage.dummy;
  if(mode==='dummy_string')data.manage.dummy='false';
  if(mode==='sold')data.advertisement.status='SOLD';
  if(mode==='unknown_status')data.advertisement.status='UNKNOWN';
  if(mode==='status_missing')delete data.advertisement;
  return mode==='native_no_mime'?new Response(JSON.stringify(data)):Response.json(data);
 }
 if(url.origin==='https://api.cloudflare.com')stats.browserCalls++;
 stats.unexpected.push({origin:url.origin,path:url.pathname,method:request.method});return new Response('Unexpected outbound',{status:502});
}};`;
async function loadScript(filename){let script=fs.readFileSync(filename,'utf8');if(script.startsWith('--')){const boundary=script.split('\r\n')[0].slice(2),form=await new Response(script,{headers:{'Content-Type':'multipart/form-data; boundary='+boundary}}).formData(),metadata=JSON.parse(form.get('metadata'));script=await form.get(metadata.main_module).text();}return script;}
(async()=>{
 const script=await loadScript(process.argv[2]);assert(script.includes('api.tavily.com'));assert(script.includes('api.encar.com'));
 const withBrowser={...ENV,CLOUDFLARE_ACCOUNT_ID:'a'.repeat(32),CLOUDFLARE_BROWSER_TOKEN:'synthetic-browser-token'};
 let outbound=0;const options={workers:[
  ...[['api',ENV],['no-search-key-api',AUTH_ENV],['legacy-browser-api',withBrowser]].map(([name,bindings])=>({name,modulesRoot:'/native-simple-api',modules:[{type:'ESModule',path:'/native-simple-api/'+name+'.mjs',contents:script}],compatibilityDate:'2026-10-01',bindings,serviceBindings:{ASSETS:()=>new WorkerResponse('synthetic-static')},outboundService:'id-fixture'})),
  {name:'id-fixture',modulesRoot:'/native-simple-api',modules:[{type:'ESModule',path:'/native-simple-api/fixture.mjs',contents:fixture}],compatibilityDate:'2026-10-01'}
 ],cf:false,outboundService:()=>{outbound++;return new WorkerResponse('Actual outbound prohibited',{status:502});}};
 const runtime=new Miniflare(typeof convertV4MiniflareOptions==='function'?{...convertV4MiniflareOptions(options),telemetry:{enabled:false}}:options),reports=[];
 try{
  const upstream=await runtime.getWorker('id-fixture'),noKey=await runtime.getWorker('no-search-key-api'),legacyBrowser=await runtime.getWorker('legacy-browser-api');
  const requestOptions=(plate=PLATE,extra={})=>({method:'POST',headers:{Origin:ORIGIN,'Content-Type':'application/json',Authorization:'Bearer '+JWT},body:JSON.stringify({plate,...extra})});
  const call=(plate=PLATE,extra={})=>runtime.dispatchFetch(ORIGIN+'/api/encar-id',requestOptions(plate,extra));
  const stubOptions=()=>{const init=requestOptions();delete init.headers.Origin;return init;};
  const state=async()=>{const s=await(await upstream.fetch('https://fixture.internal/stats')).json();assert.deepEqual(s.unexpected,[],'No unexpected network, redirects, browser or writes');assert.equal(s.browserCalls,0);return s;};
  const reset=mode=>upstream.fetch('https://fixture.internal/reset?mode='+mode);
  const safe=(response,body)=>{assert.match(response.headers.get('Content-Type')||'',/^application\/json/);assert.match(response.headers.get('Cache-Control')||'',/no-store/);assert.equal(response.headers.get('X-Snote-Release'),'2.294');const text=JSON.stringify(body);for(const privateValue of['PRIVATE',SEARCH_KEY,JWT,USER,COMPANY,'sourceUrl','priceWon'])assert(!text.includes(privateValue),'Response leaked '+privateValue);};
  await reset('found');
  for(const [worker,configured]of [[null,true],[noKey,false],[legacyBrowser,true]]){const response=worker?await worker.fetch(ORIGIN+'/api/encar-id'):await runtime.dispatchFetch(ORIGIN+'/api/encar-id');assert.equal(response.status,200);assert.deepEqual(await response.json(),{ok:true,configured,provider:'encar',release:'2.294'});}
  let s=await state();assert.equal(s.auth+s.members+s.searches.length+s.nativeChecks.length,0);reports.push({mode:'configuration-only',externalCalls:0});
  for(const [kind,status]of [['foreign-origin',403],['extra-url',400],['missing-auth',401],['invalid-plate',400],['bad-json',400],['wrong-media',415],['oversize-body',413],['unsupported-method',405]]){
   const init=requestOptions();if(kind==='foreign-origin')init.headers.Origin='https://foreign.invalid';if(kind==='extra-url')init.body=JSON.stringify({plate:PLATE,url:'https://foreign.invalid'});if(kind==='missing-auth')delete init.headers.Authorization;if(kind==='invalid-plate')init.body=JSON.stringify({plate:'invalid'});if(kind==='bad-json')init.body='{broken';if(kind==='wrong-media')init.headers['Content-Type']='text/plain';if(kind==='oversize-body')init.body=JSON.stringify({plate:'가'.repeat(400)});if(kind==='unsupported-method')init.method='PUT';
   const response=await runtime.dispatchFetch(ORIGIN+'/api/encar-id',init);assert.equal(response.status,status,kind);s=await state();assert.equal(s.auth+s.members+s.searches.length+s.nativeChecks.length,0,kind);reports.push({mode:kind,status});
  }
  for(const mode of ['found','second_plate','numeric_id','ci_found','fallback','native_no_mime']){
   await reset(mode);const plate=mode==='second_plate'?SECOND_PLATE:PLATE,response=await call(plate),body=await response.json();safe(response,body);s=await state();assert.equal(response.status,200,JSON.stringify({mode,body}));assert.deepEqual(body,{ok:true,status:'found',plate,id:mode==='second_plate'?SECOND_ID:ID,provider:'encar'});assert.equal(s.auth,1);assert.equal(s.members,1);assert.equal(s.searches.length,mode==='fallback'?2:1);assert.equal(s.nativeChecks.length,1);reports.push({mode,status:200,searches:s.searches.length,nativeChecks:1});
  }
  const errors=[['search_auth',502,'SEARCH_AUTH_FAILED'],['search_rate',429,'SEARCH_RATE_LIMITED'],['search_error',502,'SEARCH_UNAVAILABLE'],['search_redirect',502,'SEARCH_UNAVAILABLE'],['search_invalid',502,'SEARCH_UNAVAILABLE'],['search_oversize',502,'SEARCH_UNAVAILABLE'],['empty',502,'SEARCH_NO_CANDIDATE'],['no_candidate',502,'SEARCH_NO_CANDIDATE'],...['id_mismatch','plate_mismatch','dummy','dummy_missing','dummy_string','sold','unknown_status','status_missing','missing_state'].map(mode=>[mode,502,'ENCAR_ID_UNVERIFIED']),['native_blocked',502,'ENCAR_ACCESS_BLOCKED'],['native_rate',429,'ENCAR_RATE_LIMITED'],...['native_unavailable','native_redirect','native_malformed','native_html','native_oversize','native_stream_oversize'].map(mode=>[mode,502,'ENCAR_UNAVAILABLE']),['ambiguous',502,'ENCAR_AMBIGUOUS'],['candidate_bound',502,'ENCAR_ID_UNVERIFIED']];
  for(const [mode,status,code]of errors){
   await reset(mode);const response=await call(),body=await response.json();safe(response,body);s=await state();assert.equal(response.status,status,JSON.stringify({mode,body}));assert.equal(body.code,code,mode);assert.equal(body.ok,false);assert.equal(body.status,'error');assert(!('id'in body));assert.equal(s.auth,1);assert.equal(s.members,1);assert(s.searches.length<=2);assert(s.nativeChecks.length<=6);assert.equal(new Set(s.nativeChecks).size,s.nativeChecks.length);
   if(['empty','no_candidate'].includes(mode)){assert.equal(s.searches.length,2);assert.equal(s.nativeChecks.length,0);assert.notEqual(body.code,'NOT_FOUND','An indexed miss is not proof no advertisement exists');}
   if(mode==='candidate_bound')assert.equal(s.nativeChecks.length,6);
   if(mode.startsWith('search_'))assert.equal(s.nativeChecks.length,0);
   reports.push({mode,status,code,searches:s.searches.length,nativeChecks:s.nativeChecks.length});
  }
  for(const [mode,status,code]of [['denied',403,'STAFF_REQUIRED'],['auth_error',502,'AUTH_UNAVAILABLE'],['anonymous',401,'AUTH_FAILED']]){await reset(mode);const response=await call(),body=await response.json();safe(response,body);s=await state();assert.equal(response.status,status);assert.equal(body.code,code);assert.equal(s.searches.length+s.nativeChecks.length,0);reports.push({mode,status});}
  await reset('found');{const response=await noKey.fetch(ORIGIN+'/api/encar-id',stubOptions()),body=await response.json();safe(response,body);s=await state();assert.equal(response.status,503);assert.equal(body.code,'SEARCH_NOT_CONFIGURED');assert.equal(s.auth,1);assert.equal(s.members,1);assert.equal(s.searches.length+s.nativeChecks.length,0);reports.push({mode:'missing-search-key',status:503});}
  await reset('found');{const response=await legacyBrowser.fetch(ORIGIN+'/api/encar-id',stubOptions()),body=await response.json();safe(response,body);s=await state();assert.equal(response.status,200);assert.equal(body.provider,'encar');assert.equal(s.nativeChecks.length,1);reports.push({mode:'legacy-browser-settings-ignored',status:200,browserCalls:0});}
  for(const [mode,expected]of [['found','FOUND'],['ci_found','FOUND'],['plate_mismatch','ENCAR_ID_UNVERIFIED'],['native_html','ENCAR_UNAVAILABLE'],['empty','SEARCH_NO_CANDIDATE'],['search_auth','SEARCH_AUTH_FAILED']]){
   await reset(mode);const response=await call(PLATE,{diagnostic:'simple'}),body=await response.json();safe(response,body);s=await state();assert.equal(response.status,200);assert.equal(body.status,'diagnostic');assert.equal(body.report.code,expected);assert(!('id'in body));assert(!('plate'in body));assert(!JSON.stringify(body).includes(PLATE));assert.equal(body.report.checks.length,s.nativeChecks.length);assert.equal(body.report.counts.nativeRequests,s.nativeChecks.length);
   if(expected==='FOUND'){assert.equal(body.report.id,ID);assert.deepEqual(body.report.checks,[{id:ID,code:'FOUND',upstreamStatus:200,stateShape:'official_json',preloadedMarker:false,nextDataMarker:false}]);}
   reports.push({mode:'diagnostic-'+mode,status:200,code:expected});
  }
  await reset('concurrent');{const responses=await Promise.all([call(),call()]),bodies=await Promise.all(responses.map(response=>response.json()));s=await state();assert(responses.every(response=>response.status===200));assert(bodies.every(body=>body.id===ID&&body.provider==='encar'));assert.equal(s.auth,2);assert.equal(s.members,2);assert.equal(s.searches.length,1,'Fresh Auth for both callers before sharing one pending provider operation');assert.equal(s.nativeChecks.length,1);reports.push({mode:'concurrent-same-scope',auth:2,members:2,searches:1,nativeChecks:1});}
  await reset('found');{const response=await call();assert.equal(response.status,200);s=await state();assert.equal(s.searches.length,1,'Settled provider work must be removed, not reused as a result cache');reports.push({mode:'settled-result-not-cached',searches:1});}
  // dispatchFetch disconnects do not preserve an observable request lifetime
  // across service-bound fixture workers. Handler, provider and shared-pending
  // cancellation are verified by their unit suites, not claimed by this run.
  assert.equal(outbound,0);console.log('PASS native compiled Pages Encar lookup: fresh staff authorization, bounded global search, CI hints, fixed official JSON identity/status/non-dummy proof, no Browser Run dependency, safe errors/reports and pending sharing. Synthetic only; actual outbound=0.');console.log(JSON.stringify({reports,outbound,browserCalls:0,limitations:['HTTP disconnect cancellation is verified by handler/provider/request-state unit suites, not this dispatchFetch transport.']}));
 }finally{await runtime.dispose();}
})().catch(error=>{console.error(error);process.exitCode=1;});
