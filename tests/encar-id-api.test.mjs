import test from 'node:test';
import assert from 'node:assert/strict';
import { createEncarIdHandler, onRequest } from '../functions/api/encar-id.js';
import { OVERSEAS_PUBLISHERS, OVERSEAS_LOOKUP_LIMITS, MAX_EXCLUDED_IDS } from '../functions/_shared/encar-id-overseas.mjs';

// Auth, PostgREST and the injected provider transport are controlled fixtures.
// No account, service key, live provider contract or business row is used.
const USER='11111111-1111-4111-8111-111111111111',OTHER='22222222-2222-4222-8222-222222222222',COMPANY='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PLATE='12가3456',TOKEN='eyJhbGciOiJub25lIn0.eyJzdWIiOiJzeW50aGV0aWMifQ.c3ludGhldGlj';
const ENV={SUPABASE_URL:'https://encar-id-fixture.supabase.co',SUPABASE_PUBLISHABLE_KEY:'fixture-public-key'};
const source=(id='43123456')=>'https://encar.spb.ru/auto/'+id+'/';
const DOMAINS=OVERSEAS_PUBLISHERS.map(({host})=>host),INITIAL_DOMAINS=DOMAINS.slice(0,7);
const TRUST_ALIASES=['rnd.trust-encar.ru','sochi.trust-encar.ru','lipetsk.trust-encar.ru','kazan.trust-encar.ru','encar.cbg.ru'];
const GALLERIES=['https://alokar-cars.com/apicars/car/123456/','https://makinakorea.com/al/makina/synthetic-jeep'];
const OBSERVED_AUTO='https://autopotok.kg/catalog/korea/43123456';
const preIdentityPage=()=>({url:OBSERVED_AUTO,title:'Synthetic vehicle',content:PLATE,raw_content:'# Synthetic vehicle\n\nEngine: synthetic petrol',images:['https://ci.encar.com/carpicture05/pic4312/43123456_001.jpg','https://ci.encar.com/carpicture05/pic4312/43123456_002.jpg']});
function wrappedGalleryPage(mode){const images=preIdentityPage().images,host=mode==='foreign-host'?'alokar-cars.com':'autopotok.kg',wrap=value=>'https://'+host+'/api/img/960/'+Buffer.from(value).toString('base64').replace(/=+$/u,'')+'.webp';return{url:OBSERVED_AUTO,raw_content:'# Synthetic vehicle\n\nLicense plate: '+PLATE,images:mode==='duplicate-view'?[images[0],wrap(images[0])]:images.map(wrap)};}
const raw=()=>'# Synthetic vehicle\n\nLicense plate: '+PLATE+'\n\nEncar ID: 43123456\n\n[Source](https://fem.encar.com/cars/detail/43123456)\n';
const report=()=>({code:'FOUND',stage:'complete',counts:{searchRequests:1,searchResults:1,candidateIds:1,nativeRequests:1,verifiedIds:1},upstreamStatus:200,id:'43123456'});
const sourceRow=(source,extra={})=>({source,pages:0,rawPages:0,plateMatchedPages:0,explicitIdPages:0,photoIdPages:0,extractedPages:0,failedExtractPages:0,...extra});
const observation=(extra={})=>({source:'autopotok',pageIndex:0,phase:'search',rawPlate:'missing',indexedPlate:'target',indexedFieldMatched:false,indexedStandaloneMatched:false,rawContentPresent:true,indexedContentPresent:true,origin:'missing',publisherIdHint:true,imageArrayPresent:true,ciImagesPresent:true,multiViewPresent:true,reason:'origin_missing',urlId:'43123456',...extra});
const unresolved=(extra={})=>({code:'ENCAR_ID_UNVERIFIED',stage:'verification',counts:{searchRequests:2,searchResults:16,candidateIds:0,nativeRequests:0,verifiedIds:0},checks:[],upstreamStatus:200,...extra});
const searchOutcome=(extra={})=>({source:'autopotok',outcome:'complete',results:1,elapsedMs:100,upstreamStatus:200,...extra});
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
const member={user_id:USER,company_id:COMPANY,role:'dealer',active:true};
const originals=new WeakMap();
function request(body={plate:PLATE},{method='POST',headers={},signal,raw}={}){
 return new Request('https://snote.example/api/encar-id',{method,headers:{Origin:'https://snote.example','Sec-Fetch-Site':'same-origin','Content-Type':'application/json',Authorization:'Bearer '+TOKEN,...headers},...(method==='GET'||method==='HEAD'?{}:{body:raw??JSON.stringify(body)}),...(signal?{signal}:{})});
}
function fixture(t,config={}){
 const state={calls:[],providers:[],probes:[],events:[],searches:[],extracts:[]};
 if(!originals.has(t)){originals.set(t,globalThis.fetch);t.after(()=>{globalThis.fetch=originals.get(t);originals.delete(t);});}
 globalThis.fetch=async(input,options={})=>{
  const url=new URL(input);
  if(config.foreignFlow&&url.href==='https://api.tavily.com/search'){
   assert.equal(options.method,'POST');assert.equal(options.headers.Authorization,'Bearer synthetic-search-secret');assert.equal(options.headers.Accept,'application/json');assert.equal(options.redirect,'manual');assert.equal(options.cache,'no-store');assert.equal(state.calls.length,2);const body=JSON.parse(options.body);assert(Array.isArray(body.include_domains));const specific=body.include_domains.length===1,host=specific?body.include_domains[0]:null;if(specific){assert(INITIAL_DOMAINS.includes(host));assert(!state.searches.some(previous=>previous.include_domains.length===1&&previous.include_domains[0]===host));assert.equal(body.query,'"'+PLATE+'" site:'+host);}else{assert.equal(state.searches.filter(previous=>previous.include_domains.length===1).length,7);assert.deepEqual(body.include_domains,[...DOMAINS,...TRUST_ALIASES]);assert(['"'+PLATE+'" Encar','"'+(config.vin||'12 가 3456')+'" Encar'].includes(body.query));}state.searches.push(body);assert(state.searches.length<=9);assert.equal(body.exact_match,true);assert.equal(body.search_depth,'advanced');assert.equal(body.chunks_per_source,3);assert.equal(body.max_results,3);assert.equal(body.include_domains_mode,'restrict');assert.equal(body.include_images,true);assert.equal(body.include_answer,false);assert.equal(body.auto_parameters,false);assert.equal(body.include_raw_content,'markdown');
   if(config.searchResponse){const response=config.searchResponse(host,body,options);if(response!==undefined)return response;}
   if(config.observationFlow)return json({results:body.include_domains.includes('autopotok.kg')?[preIdentityPage()]:[]});
   if(config.wrappedGalleryFlow)return json({results:host==='autopotok.kg'?[wrappedGalleryPage(config.wrappedGalleryFlow)]:[]});
   if(config.wrongSourceFlow)return json({results:host==='autopotok.kg'?[{url:source(),raw_content:raw()}]:[]});
   if(config.galleryFlow){const results=GALLERIES.filter(url=>new URL(url).hostname===host).map(url=>({url,title:'Synthetic vehicle',raw_content:'# Synthetic vehicle\n\nLicense plate: '+PLATE,...(config.topLevelOnly?{}:{images:[{url:'https://ci.encar.com/carpicture05/pic4312/43123456_001.jpg'},{url:'https://ci.encar.com/carpicture05/pic4312/43123456_002.jpg'}]})}));return json({results,images:['https://ci.encar.com/carpicture05/pic4399/43999999_001.jpg']});}
   return json({results:body.include_domains.includes('encar.spb.ru')?[{url:source(),title:'Synthetic vehicle',content:'License plate: '+PLATE,raw_content:raw(),sellerPhone:'PRIVATE_SOURCE_PHONE'}]:[]});
  }
  if(config.foreignFlow&&url.href==='https://api.tavily.com/extract'){
   assert.equal(options.method,'POST');assert.equal(options.headers.Authorization,'Bearer synthetic-search-secret');assert.equal(options.headers.Accept,'application/json');assert.equal(options.redirect,'manual');assert.equal(options.cache,'no-store');const body=JSON.parse(options.body);state.extracts.push(body);const native=body.urls.every(url=>new RegExp('^https://fem[.]encar[.]com/cars/detail/[1-9][0-9]{5,11}$','u').test(url));assert(body.urls.length<= (native?3:5));assert.equal(body.extract_depth,'advanced');assert(Number.isInteger(body.timeout)&&body.timeout>=1&&body.timeout<=(native?7:8));assert.equal(body.format,'markdown');assert.equal(body.include_images,!native);if(native){assert(state.extracts.filter(value=>value.include_images===false).length<=2);return config.nativeExtractResponse?.(body,options)??json({results:[],failed_results:[]});}assert.equal(state.extracts.filter(value=>value.include_images===true).length,1);
   if(config.extractResponse)return config.extractResponse(body,options);
   if(config.observationFlow){assert.deepEqual(body.urls,[OBSERVED_AUTO]);return json({results:[preIdentityPage()],failed_results:[]});}
   if(config.wrappedGalleryFlow){assert.deepEqual(body.urls,[OBSERVED_AUTO]);return json({results:[wrappedGalleryPage(config.wrappedGalleryFlow)],failed_results:[]});}
   if(config.galleryFlow){assert(body.urls.every(value=>GALLERIES.includes(value)));return json({results:body.urls.map(url=>({url,raw_content:'# Synthetic vehicle\n\nLicense plate: '+PLATE})),images:['https://ci.encar.com/carpicture05/pic4399/43999999_001.jpg'],failed_results:[]});}
   assert(body.urls.every(value=>value===source()));
   return json({results:[{url:source(),raw_content:raw()}],failed_results:[]});
  }
  assert.equal(url.origin,ENV.SUPABASE_URL,'No unconfigured provider, browser, arbitrary URL, price or write endpoint is permitted in this fixture');
  if(url.pathname==='/rest/v1/rpc/snote_service_event'){assert.equal(config.telemetry,true);assert.equal(options.method,'POST');assert.equal(options.headers.apikey,'synthetic-service-key');assert.equal(options.headers.Authorization,'Bearer synthetic-service-key');state.events.push(JSON.parse(options.body).p_event);return json({ok:true});}
  state.calls.push({url:url.href,options});assert.equal(options.method,'GET');assert.equal(options.cache,'no-store');assert.equal(options.redirect,'manual');assert.equal(options.headers.apikey,ENV.SUPABASE_PUBLISHABLE_KEY);assert.equal(options.headers.Authorization,'Bearer '+TOKEN);
  if(options.signal?.aborted)throw new DOMException('Aborted','AbortError');
  if(url.pathname==='/auth/v1/user')return config.authResponse?.()??json(config.user===undefined?{id:USER,user_metadata:{secret:'PRIVATE_METADATA',role:'admin'}}:config.user);
  assert.equal(url.pathname,'/rest/v1/zc_members');assert.equal(url.searchParams.get('user_id'),'eq.'+USER);assert.equal(url.searchParams.get('active'),'eq.true');assert.equal(url.searchParams.get('limit'),'1');assert.equal(url.searchParams.get('select'),'user_id,company_id,role,active');return config.memberResponse?.()??json(config.members===undefined?[member]:config.members);
 };
 state.lookup=async(options)=>{state.providers.push('overseas');assert.deepEqual(Object.keys(options).sort(),['deadlineAt','env','plate','signal','waitUntil',...(config.vin?['vin']:[]),...(config.excludeIds?.length?['excludeIds']:[])].sort());if(config.vin)assert.equal(options.vin,config.vin);if(config.excludeIds?.length){assert.deepEqual(options.excludeIds,[...config.excludeIds].sort());assert(Object.isFrozen(options.excludeIds));}assert(Number.isSafeInteger(options.deadlineAt)&&options.deadlineAt<=Date.now()+45000);assert.equal(options.plate,PLATE);assert.equal(options.signal.aborted,false);assert.equal(state.calls.length,2,'Auth and active membership precede overseas discovery');return config.lookup?config.lookup(options):{status:'found',plate:PLATE,id:'43123456',provider:'overseas',sourceUrl:source(),priceWon:1000000,sellerPhone:'PRIVATE_PHONE'};};
 state.probe=async(options)=>{state.probes.push(options);assert.deepEqual(Object.keys(options).sort(),['deadlineAt','env','plate','signal',...(config.vin?['vin']:[]),...(config.excludeIds?.length?['excludeIds']:[])].sort());if(config.vin)assert.equal(options.vin,config.vin);if(config.excludeIds?.length){assert.deepEqual(options.excludeIds,[...config.excludeIds].sort());assert(Object.isFrozen(options.excludeIds));}assert(Number.isSafeInteger(options.deadlineAt)&&options.deadlineAt<=Date.now()+45000);assert.equal(options.plate,PLATE);assert.equal(options.signal.aborted,false);assert(state.calls.length>=2,'Auth and active membership precede a diagnostic check');return config.probe?config.probe(options):report();};
 return state;
}
async function run(handler,req=request(),env=ENV){const response=await handler({request:req,env});assert.match(response.headers.get('Cache-Control'),/no-store.*private/);assert.equal(response.headers.get('X-Content-Type-Options'),'nosniff');assert.equal(response.headers.get('Cross-Origin-Resource-Policy'),'same-origin');assert.match(response.headers.get('Content-Type'),/^application\/json/);return{response,status:response.status,body:await response.json()};}
function noTraffic(state){assert.deepEqual(state.calls,[]);assert.deepEqual(state.providers,[]);assert.deepEqual(state.probes,[]);assert.deepEqual(state.events,[]);assert.deepEqual(state.searches,[]);assert.deepEqual(state.extracts,[]);}
// Provider-key work can finish after thousands of event-loop turns on CI.
// Wait on real elapsed time without ticking the mocked request deadline.
const realDelay=globalThis.setTimeout;
async function until(check){
 const deadline=performance.now()+2000;
 while(!check()){
  if(performance.now()>=deadline)assert.fail('Synthetic request did not reach its expected barrier');
  await new Promise(resolve=>realDelay(resolve,2));
 }
}
test('rejected advertisement IDs validate before authentication with strict type, uniqueness and count bounds',async t=>{
 const s=fixture(t),handler=createEncarIdHandler({lookup:s.lookup,probe:s.probe});
 for(const excludeIds of[null,{},false,'43123456',123,[null],[43123456],[''],[' 43123456'],['43123456 '],['01234567'],['12345'],['1234567890123'],['https://private.invalid'],['43123456','43123456'],Array.from({length:MAX_EXCLUDED_IDS+1},(_,i)=>String(999999999999-i))]){
  for(const diagnostic of[false,true])assert.equal((await run(handler,request({plate:PLATE,excludeIds,...(diagnostic?{diagnostic:'simple'}:{})}))).status,400,JSON.stringify(excludeIds));
 }
 noTraffic(s);
});

test('up to one hundred rejected IDs normalize once and pass only to authorized lookup or diagnostic options',async t=>{
 assert.equal(MAX_EXCLUDED_IDS,100);
 const excludeIds=Array.from({length:MAX_EXCLUDED_IDS},(_,i)=>String(999999999999-i));
 assert(Buffer.byteLength(JSON.stringify({plate:PLATE,excludeIds}))>1024);
 for(const diagnostic of[false,true]){
  const s=fixture(t,{excludeIds}),body={plate:PLATE,excludeIds,...(diagnostic?{diagnostic:'simple'}:{})},r=await run(createEncarIdHandler({lookup:s.lookup,probe:s.probe}),request(body,{headers:{'Content-Length':String(Buffer.byteLength(JSON.stringify(body)))}}));
  assert.equal(r.status,200);assert.equal(s.calls.length,2);for(const id of excludeIds)assert(!JSON.stringify(r.body).includes(id));
 }
 for(const diagnostic of[false,true]){const s=fixture(t),r=await run(createEncarIdHandler({lookup:s.lookup,probe:s.probe}),request({plate:PLATE,excludeIds:[],...(diagnostic?{diagnostic:'simple'}:{})}));assert.equal(r.status,200);}
});

test('excluded successes and selectable diagnostics fail closed even if an injected provider ignores feedback',async t=>{
 const excludeIds=['43123456'];
 let s=fixture(t,{excludeIds}),r=await run(createEncarIdHandler({lookup:s.lookup}),request({plate:PLATE,excludeIds}));assert.equal(r.status,422);assert.equal(r.body.code,'ENCAR_ID_UNVERIFIED');assert(!('id'in r.body));
 for(const unsafe of[report(),unresolved({counts:{searchRequests:1,searchResults:1,candidateIds:1,nativeRequests:0,verifiedIds:0},candidates:[{id:'43123456',source:'trust'}]}),unresolved({counts:{searchRequests:1,searchResults:1,candidateIds:1,nativeRequests:1,verifiedIds:0},checks:[{id:'43123456',code:'ENCAR_STATE_MISSING',stateShape:'official_page',preloadedMarker:false,nextDataMarker:false}]})]){
  s=fixture(t,{excludeIds,probe:()=>unsafe});r=await run(createEncarIdHandler({probe:s.probe}),request({plate:PLATE,excludeIds,diagnostic:'simple'}));assert.equal(r.status,200);assert.equal(r.body.report.code,'REPORT_UNAVAILABLE');assert(!JSON.stringify(r.body).includes('43123456'));
 }
 const providerError=Object.assign(Error('PRIVATE_EXCLUDED_FAILURE'),{code:'ENCAR_ID_UNVERIFIED',report:unresolved({counts:{searchRequests:1,searchResults:1,candidateIds:1,nativeRequests:0,verifiedIds:0},candidates:[{id:'43123456',source:'trust'}]})});
 s=fixture(t,{excludeIds,lookup:()=>{throw providerError;}});r=await run(createEncarIdHandler({lookup:s.lookup}),request({plate:PLATE,excludeIds}));assert.equal(r.status,422);assert(!('report'in r.body));assert(!JSON.stringify(r.body).includes('43123456'));
});

test('rejected URL hints are stripped from otherwise valid observation-only reports',async t=>{
 const excludeIds=['43123456'],input=unresolved({observations:[observation()]});const s=fixture(t,{excludeIds,probe:()=>input}),r=await run(createEncarIdHandler({probe:s.probe}),request({plate:PLATE,excludeIds,diagnostic:'simple'}));
 assert.equal(r.status,200);assert.equal(r.body.report.code,input.code);assert.equal(r.body.report.observations.length,1);assert(!Object.hasOwn(r.body.report.observations[0],'urlId'));assert(!JSON.stringify(r.body).includes('43123456'));assert.equal(input.observations[0].urlId,'43123456');
});

test('rejected numeric URL tokens are removed from original source links without substring false positives',async t=>{
 const excludeIds=['43123456'],urls=['https://senatcars.ru/korean/car/synthetic-43123456','https://senatcars.ru/search?id=%34%33%31%32%33%34%35%36&opaque=%ff','https://senatcars.ru/korean/car/synthetic-1431234560'];
 const input=unresolved({sourceLinks:urls.map(url=>({source:'senat',url}))}),s=fixture(t,{excludeIds,probe:()=>input}),r=await run(createEncarIdHandler({probe:s.probe}),request({plate:PLATE,excludeIds,diagnostic:'simple'}));
 assert.equal(r.status,200);assert.equal(r.body.report.code,'ENCAR_ID_UNVERIFIED');assert.deepEqual(r.body.report.sourceLinks,[{source:'senat',url:urls[2]}]);assert.equal(input.sourceLinks.length,3);
});

test('canonical rejection sets coalesce while changed sets and empty feedback stay isolated in both lookup modes',async t=>{
 for(const diagnostic of[false,true]){
  const s=fixture(t),observed=[],releases=[];let hashes=0;
  const digest=crypto.subtle.digest.bind(crypto.subtle),hashMock=t.mock.method(crypto.subtle,'digest',async(...args)=>{const result=await digest(...args);hashes++;return result;});
  const operation=options=>{observed.push(options);return new Promise(resolve=>releases.push(()=>resolve(diagnostic?report():{status:'found',plate:PLATE,id:'43123456',provider:'overseas',sourceUrl:source()})));};
  const handler=createEncarIdHandler({lookup:operation,probe:operation});
  const bodies=[{excludeIds:['43200002','43200001']},{excludeIds:['43200001','43200002']},{excludeIds:['43200001']},{excludeIds:[]},{}];
  const requests=bodies.map(extra=>run(handler,request({plate:PLATE,...extra,...(diagnostic?{diagnostic:'simple'}:{})})));
  try{await until(()=>s.calls.length===10&&hashes===5&&observed.length===3);await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(observed.filter(value=>value.excludeIds).map(value=>JSON.stringify(value.excludeIds)).sort(),['["43200001","43200002"]','["43200001"]'].sort());assert.equal(observed.filter(value=>!Object.hasOwn(value,'excludeIds')).length,1);}
  finally{hashMock.mock.restore();releases.forEach(release=>release());}
  for(const result of await Promise.all(requests))assert.equal(result.status,200);assert.equal(observed.length,3);
 }
});

test('a newly rejected ID cannot reuse a prior in-flight result and the exclusion array cannot be mutated upstream',async t=>{
 const s=fixture(t),observed=[];let release;
 const operation=options=>{observed.push(options);assert(Object.isFrozen(options.excludeIds));if(options.excludeIds.includes('43123456')){assert.throws(()=>options.excludeIds.pop(),TypeError);return{status:'found',plate:PLATE,id:'43999999',provider:'overseas',sourceUrl:source('43999999')};}return new Promise(resolve=>{release=()=>resolve({status:'found',plate:PLATE,id:'43123456',provider:'overseas',sourceUrl:source()});});};
 const handler=createEncarIdHandler({lookup:operation}),old=run(handler,request({plate:PLATE,excludeIds:['43200001']}));await until(()=>observed.length===1);
 const fresh=await run(handler,request({plate:PLATE,excludeIds:['43200001','43123456']}));assert.equal(fresh.status,200);assert.equal(fresh.body.id,'43999999');assert.equal(observed.length,2);release();const previous=await old;assert.equal(previous.body.id,'43123456');assert.equal(s.calls.length,4);
});

test('configuration GET exposes search-key presence only without Browser Run requirements or provider traffic',async t=>{
 const s=fixture(t);for(const token of['','synthetic-browser-secret'])for(const [searchKey,configured]of [[undefined,false],['',false],['   ',false],['synthetic-search-secret',true],['  synthetic-search-secret  ',true],['bad\nsecret',false],['x'.repeat(4097),false]]){
  const r=await run(onRequest,request({}, {method:'GET',headers:{Authorization:''}}),{...ENV,CLOUDFLARE_ACCOUNT_ID:'a'.repeat(32),CLOUDFLARE_BROWSER_TOKEN:token,TAVILY_API_KEY:searchKey});assert.equal(r.status,200);assert.deepEqual(r.body,{ok:true,configured,provider:'overseas',release:'2.309'});assert(!JSON.stringify(r.body).includes('synthetic-browser-secret'));assert(!JSON.stringify(r.body).includes('synthetic-search-secret'));assert(!JSON.stringify(r.body).includes(ENV.SUPABASE_URL));
 }noTraffic(s);
});
test('verified active membership returns only the requested original advertisement ID',async t=>{
 const s=fixture(t),r=await run(createEncarIdHandler({lookup:s.lookup}));assert.equal(r.status,200);assert.deepEqual(r.body,{ok:true,status:'found',plate:PLATE,id:'43123456',provider:'overseas'});assert.equal(s.calls.length,2);assert.deepEqual(s.providers,['overseas']);const text=JSON.stringify(r.body);for(const value of['PRIVATE_METADATA','PRIVATE_PHONE','priceWon','sourceUrl',TOKEN,USER,COMPANY])assert(!text.includes(value));
});
test('production refuses a missing search key after authorization without contacting any provider',async t=>{
 for(const env of [ENV,{...ENV,CLOUDFLARE_ACCOUNT_ID:'a'.repeat(32),CLOUDFLARE_BROWSER_TOKEN:'synthetic-browser-secret'}]){
  const s=fixture(t),r=await run(onRequest,request(),env);assert.equal(r.status,503);assert.equal(r.body.code,'SEARCH_NOT_CONFIGURED');assert.equal(r.body.status,'error');assert(!('id'in r.body));assert.equal(s.calls.length,2);assert.deepEqual(s.providers,[]);assert.deepEqual(s.searches,[]);assert.deepEqual(s.extracts,[]);
 }
});
test('a plate-matched TLV route survives the public API only as a manual-confirmation candidate when official extraction is missing',async t=>{
 const id='43123456',url='https://tlv-auto-korea.kg/catalog/'+id,page={url,title:'Synthetic matched vehicle',content:'License plate: '+PLATE,raw_content:'# Synthetic vehicle\n\nLicense plate: '+PLATE};
 const s=fixture(t,{foreignFlow:true,searchResponse:host=>json({results:host==='tlv-auto-korea.kg'?[page]:[]}),extractResponse:body=>json({results:body.urls.map(url=>({...page,url})),failed_results:[]}),nativeExtractResponse:()=>json({results:[],failed_results:[]})});
 const r=await run(onRequest,request(),{...ENV,TAVILY_API_KEY:'synthetic-search-secret'});
 assert.equal(r.status,422);assert.equal(r.body.code,'ENCAR_ID_UNVERIFIED');assert(!('id' in r.body));
 assert.deepEqual(r.body.report.candidates,[{id,source:'tlv'}]);assert.equal(r.body.report.counts.verifiedIds,0);assert.equal(r.body.report.counts.candidateIds,1);assert.equal(r.body.report.counts.nativeRequests,1);
 assert.deepEqual(r.body.report.checks.map(({id,code})=>({id,code})),[{id,code:'ENCAR_STATE_MISSING'}]);
 assert(s.extracts.some(body=>body.include_images===false&&body.urls.includes('https://fem.encar.com/cars/detail/'+id)));assert(!JSON.stringify(r.body).includes('synthetic-search-secret'));
});

test('the production default searches seven initial overseas sources through bounded Tavily calls without browser or native Encar requests',async t=>{
 for(const browserSettings of [{},{CLOUDFLARE_ACCOUNT_ID:'invalid-ignored-account',CLOUDFLARE_BROWSER_TOKEN:'invalid-ignored-browser-token'}]){
  const s=fixture(t,{foreignFlow:true}),r=await run(onRequest,request(),{...ENV,TAVILY_API_KEY:'synthetic-search-secret',...browserSettings});
  assert.equal(r.status,200);assert.deepEqual(r.body,{ok:true,status:'found',plate:PLATE,id:'43123456',provider:'overseas'});assert.equal(s.calls.length,2);assert.equal(s.searches.length,7);assert.deepEqual(s.searches.flatMap(body=>body.include_domains).sort(),[...INITIAL_DOMAINS].sort());assert(s.extracts.length<=1);assert.deepEqual(s.providers,[]);assert.deepEqual(s.probes,[]);assert.equal(r.response.headers.get('X-Snote-Release'),'2.309');assert(!JSON.stringify(r.body).includes('PRIVATE'));assert(!JSON.stringify(r.body).includes('synthetic-search-secret'));
 }
});
test('the production default accepts source-bound image corroboration and cannot use unbound query images as proof',async t=>{
 for(const topLevelOnly of [false,true]){
  const s=fixture(t,{foreignFlow:true,galleryFlow:true,topLevelOnly}),r=await run(onRequest,request(),{...ENV,TAVILY_API_KEY:'synthetic-search-secret'});assert.equal(s.searches.length,7);assert(s.searches.every(body=>body.include_images===true));assert.deepEqual(s.probes,[]);
  if(topLevelOnly){assert.equal(r.status,422);assert.equal(r.body.code,'ENCAR_ID_UNVERIFIED');assert(!('id'in r.body));assert.equal(s.extracts.length,1);}else{assert.equal(r.status,200);assert.deepEqual(r.body,{ok:true,status:'found',plate:PLATE,id:'43123456',provider:'overseas'});assert.equal(s.extracts.length,0);}
  assert(!('sources'in r.body));assert(!JSON.stringify(r.body).includes('43999999'));
 }
});
test('one failed production lookup retains an unverified URL candidate and pre-identity gallery hints without accepting or re-searching them',async t=>{
 const s=fixture(t,{foreignFlow:true,observationFlow:true}),r=await run(onRequest,request(),{...ENV,TAVILY_API_KEY:'synthetic-search-secret'});assert.equal(r.status,422);assert.equal(r.body.ok,false);assert.equal(r.body.code,'ENCAR_ID_UNVERIFIED');assert(!('id'in r.body));assert.equal(r.body.report.code,r.body.code);assert.deepEqual(r.body.report.counts,{searchRequests:7,searchResults:1,candidateIds:1,nativeRequests:1,verifiedIds:0});assert.deepEqual(r.body.report.candidates,[{id:'43123456',source:'autopotok'}]);assert.deepEqual(r.body.report.checks,[{id:'43123456',code:'ENCAR_STATE_MISSING',stateShape:'official_page',preloadedMarker:false,nextDataMarker:false}]);assert.equal(s.searches.length,7);assert.equal(s.extracts.length,1);assert.equal(s.extracts[0].include_images,false);assert.equal(s.calls.length,2);assert.deepEqual(s.probes,[]);
 const row=r.body.report.sources.find(row=>row.source==='autopotok');assert.equal(row.rawPages,1);assert.equal(row.plateMatchedPages,0);assert.equal(row.photoIdPages,0);assert.equal(r.body.report.observations.length,1);assert.deepEqual(r.body.report.observations.map(row=>row.phase),['search']);
 for(const observed of r.body.report.observations){assert.equal(observed.source,'autopotok');assert.equal(observed.pageIndex,0);assert.equal(observed.rawContentPresent,true);assert.equal(observed.indexedContentPresent,true);assert.equal(observed.rawPlate,'missing');assert.equal(observed.indexedPlate,'target');assert.equal(observed.indexedFieldMatched,false);assert.equal(observed.indexedStandaloneMatched,true);assert.equal(observed.origin,'missing');assert.equal(observed.publisherIdHint,true);assert.equal(observed.urlId,'43123456');assert.equal(observed.imageArrayPresent,true);assert.equal(observed.ciImagesPresent,true);assert.equal(observed.multiViewPresent,true);}
 for(const value of [PLATE,OBSERVED_AUTO,'Engine: synthetic petrol','ci.encar.com','synthetic-search-secret'])assert(!JSON.stringify(r.body).includes(value));assert(new TextEncoder().encode(JSON.stringify(r.body)).byteLength<=16384);
});
test('the production default recognizes only source-bound Autopotok image wrappers and counts distinct original views',async t=>{
 for(const mode of ['valid','foreign-host','duplicate-view']){
  const s=fixture(t,{foreignFlow:true,wrappedGalleryFlow:mode}),r=await run(onRequest,request(),{...ENV,TAVILY_API_KEY:'synthetic-search-secret'});assert.equal(s.calls.length,2);assert.equal(s.searches.length,7);assert.deepEqual(s.probes,[]);
  if(mode==='valid'){assert.equal(r.status,200);assert.deepEqual(r.body,{ok:true,status:'found',plate:PLATE,id:'43123456',provider:'overseas'});assert.equal(s.extracts.length,0);}else{const preview=mode==='duplicate-view';assert.equal(r.status,422);assert.equal(r.body.code,'ENCAR_ID_UNVERIFIED');assert(!('id'in r.body));assert.equal(s.extracts.length,1);assert.equal(s.extracts[0].include_images,!preview);assert.equal(r.body.report.counts.candidateIds,preview?1:0);assert.equal(r.body.report.counts.nativeRequests,preview?1:0);assert.equal(r.body.report.counts.verifiedIds,0);if(preview){assert.deepEqual(r.body.report.candidates,[{id:'43123456',source:'autopotok'}]);assert.equal(r.body.report.checks.length,1);assert.equal(r.body.report.checks[0].code,'ENCAR_STATE_MISSING');}else{assert(!('candidates'in r.body.report));assert.deepEqual(r.body.report.checks,[]);}assert(r.body.report.observations.every(row=>row.imageArrayPresent&&row.ciImagesPresent===preview&&!row.multiViewPresent));}
  assert(!JSON.stringify(r.body).includes('/api/img/'));assert(!JSON.stringify(r.body).includes('synthetic-search-secret'));
 }
});
test('a Search result from another registered publisher cannot bypass the requested source boundary',async t=>{
 const s=fixture(t,{foreignFlow:true,wrongSourceFlow:true}),r=await run(onRequest,request(),{...ENV,TAVILY_API_KEY:'synthetic-search-secret'});assert.equal(r.status,422);assert.equal(r.body.code,'SEARCH_NO_CANDIDATE');assert(!('id'in r.body));assert.equal(r.body.report.counts.searchRequests,9);assert.equal(r.body.report.counts.searchResults,1);assert.equal(r.body.report.counts.candidateIds,0);assert(r.body.report.sources.every(row=>row.pages===0));assert.deepEqual(r.body.report.observations,[]);assert.equal(s.searches.length,9);assert.equal(s.extracts.length,0);assert.deepEqual(s.probes,[]);
});
test('one timed-out Search preserves completed proof and conflict evidence without retries or an empty-success response',async t=>{
 t.mock.timers.enable({apis:['Date','setTimeout'],now:Date.UTC(2026,11,5)});
 for(const kind of ['found','conflict','empty']){
  let release;const late=new Promise(resolve=>release=resolve),s=fixture(t,{foreignFlow:true,searchResponse:host=>host==='senatcars.ru'?late:json({results:kind!=='empty'&&host==='encar.spb.ru'?[{url:source(),raw_content:raw()}]:kind==='conflict'&&host==='autopotok.kg'?[{url:OBSERVED_AUTO,raw_content:raw().replaceAll('43123456','43999999')}]:[]})}),waiting=run(onRequest,request(),{...ENV,TAVILY_API_KEY:'synthetic-search-secret'});
  await until(()=>s.searches.length===7);await new Promise(resolve=>setImmediate(resolve));t.mock.timers.tick(14000);const r=await waiting;
  if(kind==='found'){assert.equal(r.status,200);assert.deepEqual(r.body,{ok:true,status:'found',plate:PLATE,id:'43123456',provider:'overseas'});}else{assert.equal(r.status,kind==='conflict'?409:502);assert.equal(r.body.code,kind==='conflict'?'ENCAR_AMBIGUOUS':'SEARCH_UNAVAILABLE');assert.equal(r.body.report.counts.searchResults,kind==='conflict'?2:0);assert.equal(r.body.report.counts.candidateIds,kind==='conflict'?2:0);assert.equal(r.body.report.searches.length,7);assert.deepEqual(r.body.report.searches.find(row=>row.source==='senat'),{source:'senat',outcome:'timeout',results:0,elapsedMs:14000});assert(!('id'in r.body));}
  assert.equal(s.searches.length,kind==='empty'?9:7);assert.equal(s.extracts.length,0);assert.deepEqual(s.probes,[]);const snapshot=JSON.stringify(r.body);release(json({results:[{url:'https://senatcars.ru/korean/car/late-synthetic',raw_content:raw().replaceAll('43123456','43999999')}]}));await new Promise(resolve=>setImmediate(resolve));assert.equal(JSON.stringify(r.body),snapshot);
 }
});

test('body and Auth time remain part of the original deadline passed to both provider modes',async t=>{
 t.mock.timers.enable({apis:['Date','setTimeout'],now:Date.UTC(2026,11,5)});
 for(const diagnostic of [false,true]){
  const start=Date.now();let providerDeadline;const delay=value=>new Promise(resolve=>setTimeout(()=>resolve(json(value)),4000)),s=fixture(t,{authResponse:()=>delay({id:USER}),memberResponse:()=>delay([member]),lookup:options=>{providerDeadline=options.deadlineAt;return{status:'found',plate:PLATE,id:'43123456',provider:'overseas',sourceUrl:source()};},probe:options=>{providerDeadline=options.deadlineAt;return report();}}),waiting=run(createEncarIdHandler({lookup:s.lookup,probe:s.probe}),request(diagnostic?{plate:PLATE,diagnostic:'simple'}:{plate:PLATE}));
  await until(()=>s.calls.length===1);t.mock.timers.tick(4000);await until(()=>s.calls.length===2);t.mock.timers.tick(4000);const r=await waiting;assert.equal(r.status,200);assert.equal(providerDeadline,start+45000);assert.equal(providerDeadline-Date.now(),37000);assert(!JSON.stringify(r.body).includes('deadlineAt'));assert.equal(s.calls.length,2);
 }
});

test('a coalesced lookup uses the first operation deadline without adding it to the lookup key',async t=>{
 t.mock.timers.enable({apis:['Date','setTimeout'],now:Date.UTC(2026,11,5)});const start=Date.now(),s=fixture(t),seen=[];let release;const pending=new Promise(resolve=>release=resolve),handler=createEncarIdHandler({lookup:options=>{seen.push(options);return pending;}}),first=run(handler);
 await until(()=>seen.length===1);t.mock.timers.tick(1000);const second=run(handler);await until(()=>s.calls.length===4);await new Promise(resolve=>setImmediate(resolve));assert.equal(seen.length,1);assert.equal(seen[0].deadlineAt,start+45000);release({status:'found',plate:PLATE,id:'43123456',provider:'overseas',sourceUrl:source()});const replies=await Promise.all([first,second]);assert(replies.every(reply=>reply.status===200&&reply.body.id==='43123456'));assert(replies.every(reply=>!('deadlineAt'in reply.body)));
});

test('the default provider uses only the post-Auth remaining budget and ignores a match arriving after the caller deadline',async t=>{
 t.mock.timers.enable({apis:['Date','setTimeout'],now:Date.UTC(2026,11,5)});const start=Date.now();let releaseSearch,releaseExtract,extractSignal;const heldSearch=new Promise(resolve=>releaseSearch=resolve),heldExtract=new Promise(resolve=>releaseExtract=resolve),delay=value=>new Promise(resolve=>setTimeout(()=>resolve(json(value)),4000));
 const s=fixture(t,{foreignFlow:true,authResponse:()=>delay({id:USER}),memberResponse:()=>delay([member]),searchResponse:host=>host==='alokar-cars.com'?heldSearch:json({results:[]}),extractResponse:(body,options)=>{assert.deepEqual(body.urls,[GALLERIES[0]]);assert(body.timeout>=1&&body.timeout<=8,'Extract must use the remaining original request budget');extractSignal=options.signal;return heldExtract;}}),waiting=run(onRequest,request(),{...ENV,TAVILY_API_KEY:'synthetic-search-secret'});
 await until(()=>s.calls.length===1);t.mock.timers.tick(4000);await until(()=>s.calls.length===2);t.mock.timers.tick(4000);await until(()=>s.searches.length===7);t.mock.timers.tick(13000);releaseSearch(json({results:[{url:GALLERIES[0],raw_content:null,content:'Synthetic unresolved preview'}]}));await until(()=>s.extracts.length===1);assert.equal(Date.now()-start,21000);t.mock.timers.tick(24000);const r=await waiting;assert.equal(r.status,504);assert.equal(r.body.code,'REQUEST_TIMEOUT');assert(!('id'in r.body));assert(!('report'in r.body));assert.equal(extractSignal.aborted,true);assert.equal(s.searches.length,9);assert.equal(s.extracts.length,1);const snapshot=JSON.stringify(r.body);releaseExtract(json({results:[{url:GALLERIES[0],raw_content:raw()}],failed_results:[]}));await new Promise(resolve=>setImmediate(resolve));assert.equal(JSON.stringify(r.body),snapshot);
});
test('verified overseas lookup receives the originating Pages waitUntil with its proper context',async t=>{
 const s=fixture(t),held=[];let context;const handler=createEncarIdHandler({lookup:async args=>{assert.equal(args.env,ENV);args.waitUntil(Promise.resolve('synthetic metadata'));return s.lookup(args);}});
 context={request:request(),env:ENV,waitUntil(promise){assert.equal(this,context);held.push(promise);}};
 const response=await handler(context);assert.equal(response.status,200);assert.deepEqual((await Promise.all(held)).filter(value=>value!==undefined),['synthetic metadata']);assert.equal(held.length,2,'Both provider cleanup and pending plain-result work retain the originating context');assert.deepEqual(s.providers,['overseas']);
});
test('an unauthorized request never starts overseas search or extraction',async t=>{
 const s=fixture(t,{members:[]}),r=await run(createEncarIdHandler({lookup:s.lookup}));assert.equal(r.status,403);assert.deepEqual(s.providers,[]);
});
test('search, official Encar, legacy browser and quota failures keep proper HTTP errors without leaking provider data',async t=>{
 for(const [code,status] of [['SEARCH_NOT_CONFIGURED',503],['SEARCH_AUTH_FAILED',502],['SEARCH_RATE_LIMITED',429],['SEARCH_UNAVAILABLE',502],['SEARCH_NO_CANDIDATE',422],['ENCAR_ACCESS_BLOCKED',502],['ENCAR_RATE_LIMITED',429],['ENCAR_UNAVAILABLE',502],['ENCAR_ID_UNVERIFIED',422],['ENCAR_AMBIGUOUS',409],['BROWSER_AUTH_FAILED',502],['BROWSER_UNAVAILABLE',502],['BROWSER_BUSY',503],['UPSTREAM_RATE_LIMITED',429],['BROWSER_DAILY_LIMIT',429],['GLOAR_INPUT_MISSING',502],['GLOAR_SEARCH_UNCONFIRMED',502],['GLOAR_ID_UNVERIFIED',502],['GLOAR_ACCESS_BLOCKED',502],['GLOAR_AMBIGUOUS',502]]){
  const s=fixture(t,{lookup:()=>{throw Object.assign(new Error('PRIVATE_BROWSER_TOKEN https://secret.invalid'),{code,retryAfter:27});}}),r=await run(createEncarIdHandler({lookup:s.lookup}));assert.equal(r.status,status);assert.equal(r.body.code,code);assert.deepEqual(s.providers,['overseas']);assert(!JSON.stringify(r.body).includes('PRIVATE'));assert(!JSON.stringify(r.body).includes('secret.invalid'));if(status===429||code==='BROWSER_BUSY')assert.equal(r.response.headers.get('Retry-After'),'27');
 }
});
test('an unconfirmed absence cannot become a successful NOT_FOUND response',async t=>{
 const s=fixture(t,{lookup:()=>({status:'not_found',plate:PLATE,code:'NOT_FOUND',provider:'overseas'})}),r=await run(createEncarIdHandler({lookup:s.lookup}));assert.equal(r.status,422);assert.equal(r.body.ok,false);assert.equal(r.body.status,'error');assert.equal(r.body.code,'ENCAR_ID_UNVERIFIED');assert(!('id'in r.body));assert.deepEqual(s.providers,['overseas']);
});
test('unproven results and sources outside the exact overseas listing registry cannot become an ID response',async t=>{
 const correct={status:'found',plate:PLATE,id:'43123456',provider:'overseas',sourceUrl:source()};
 const forbidden=['',source()+'#fragment',source().replace('encar.spb.ru','encar.spb.ru:443'),source().replace('https:','http:'),source().replace('encar.spb.ru','encar.spb.ru.private.invalid'),source().replace('encar.spb.ru','user@encar.spb.ru'),'https://foreign.invalid/en/lot/43123456','https://gloar-data.com/en/lot/vehicle-vin-and-uuid','https://carsbat.com/en/detail/43123456','https://api.encar.com/v1/readside/vehicle/43123456?include=MANAGE,SPEC,CONDITION,ADVERTISEMENT','https://fem.encar.com/cars/detail/43123456','https://encar.spb.ru/catalog/43123456/'];
 for(const result of [null,{}, {...correct,plate:'12나3456'},{...correct,id:'160f5ea0-def9-4473-b2b5-457e5269cfb8'},{...correct,id:43123456},{...correct,id:'00000000'},{...correct,provider:'carnect'},{...correct,provider:'gloar'},{...correct,provider:'encar'},...forbidden.map(sourceUrl=>({...correct,sourceUrl})),{status:'not_found',plate:'12나3456',code:'NOT_FOUND'}]){
  const s=fixture(t,{lookup:()=>result}),r=await run(createEncarIdHandler({lookup:s.lookup}));assert.equal(r.status,422);assert.equal(r.body.code,'ENCAR_ID_UNVERIFIED');assert(!('id'in r.body));
 }
});
test('verified results may originate from any registered overseas listing domain without returning its URL or private fields',async t=>{
 for(const sourceUrl of [source(),'https://senatcars.ru/korean/car/synthetic-jeep','https://autopotok.kg/catalog/korea/123456','https://alokar-cars.com/apicars/car/123456/','https://makinakorea.com/al/makina/synthetic-jeep']){
  const s=fixture(t,{lookup:()=>({status:'found',plate:PLATE,id:'43123456',provider:'overseas',sourceUrl,sellerPhone:'PRIVATE_PHONE',vin:'PRIVATE_VIN'})}),r=await run(createEncarIdHandler({lookup:s.lookup}));assert.equal(r.status,200,sourceUrl);assert.deepEqual(r.body,{ok:true,status:'found',plate:PLATE,id:'43123456',provider:'overseas'});assert(!JSON.stringify(r.body).includes('PRIVATE'));assert(!('sourceUrl'in r.body));
 }
});
test('provider exceptions expose no raw exception, URL, token or attempted advertisement data',async t=>{
 const s=fixture(t,{lookup:()=>{throw Error('PRIVATE_TOKEN https://secret.invalid/?key=secret');}}),r=await run(createEncarIdHandler({lookup:s.lookup}));assert.equal(r.status,502);assert.equal(r.body.code,'PROVIDERS_UNAVAILABLE');assert(!('id'in r.body));assert(!JSON.stringify(r.body).includes('PRIVATE'));assert(!JSON.stringify(r.body).includes('secret.invalid'));assert.deepEqual(s.providers,['overseas']);
});
test('all supported active staff roles may read public advertisement IDs',async t=>{
 for(const role of['admin','dealer','accountant']){const s=fixture(t,{members:[{...member,role}]}),r=await run(createEncarIdHandler({lookup:s.lookup}));assert.equal(r.status,200,role);assert.equal(r.body.id,'43123456');}
});
test('user metadata and mismatched or inactive membership can never authorize a provider lookup',async t=>{
 for(const members of[[],null,{},[{...member,user_id:OTHER}],[{...member,active:false}],[{...member,active:'true'}],[{...member,role:'superadmin'}],[{...member,company_id:'not-a-uuid'}],[{user_id:USER,role:'admin',active:true}]]){const s=fixture(t,{members}),r=await run(createEncarIdHandler({lookup:s.lookup}));assert.equal(r.status,403);assert.equal(r.body.code,'STAFF_REQUIRED');assert.equal(s.calls.length,2);assert.deepEqual(s.providers,[]);}
});
test('malformed, anonymous and rejected Auth identities cannot reach membership or provider data',async t=>{
 for(const config of[{user:null},{user:{id:'invalid',user_metadata:{role:'admin'}}},{user:{id:USER,is_anonymous:true}},{authResponse:()=>json({message:'PRIVATE_AUTH_FAILURE'},401)}]){const s=fixture(t,config),r=await run(createEncarIdHandler({lookup:s.lookup}));assert.equal(r.status,401);assert.equal(s.calls.length,1);assert.deepEqual(s.providers,[]);assert(!JSON.stringify(r.body).includes('PRIVATE'));}
});
test('upstream authentication failures and redirects fail closed without following another host',async t=>{
 for(const authResponse of[()=>json({message:'PRIVATE_UPSTREAM'},503),()=>new Response(null,{status:302,headers:{Location:'https://secret.invalid'}}),()=>new Response('{broken',{headers:{'Content-Type':'application/json'}})]){const s=fixture(t,{authResponse}),r=await run(createEncarIdHandler({lookup:s.lookup}));assert(r.status>=400);assert.equal(s.calls.length,1);assert.deepEqual(s.providers,[]);assert(!JSON.stringify(r.body).includes('PRIVATE'));assert(!JSON.stringify(r.body).includes('secret.invalid'));}
});
test('authentication transport and malformed upstream bodies identify the Auth stage without searching providers',async t=>{
 for(const stage of['authResponse','memberResponse'])for(const response of[()=>{throw new TypeError('PRIVATE_AUTH_NETWORK https://secret.invalid');},()=>new Response('{broken'),()=>new Response('x'.repeat(65537))]){
  const s=fixture(t,{[stage]:response}),r=await run(createEncarIdHandler({lookup:s.lookup}));assert.equal(r.status,502);assert.equal(r.body.code,'AUTH_UNAVAILABLE');assert.equal(r.body.error,'로그인 정보를 확인하지 못했습니다.');assert.equal(s.calls.length,stage==='authResponse'?1:2);assert.deepEqual(s.providers,[]);assert(!JSON.stringify(r.body).includes('PRIVATE'));assert(!JSON.stringify(r.body).includes('secret.invalid'));
 }
});
test('unsupported methods and cross-origin POST fail before external traffic',async t=>{
 const s=fixture(t),handler=createEncarIdHandler({lookup:s.lookup});for(const method of['PUT','DELETE','OPTIONS']){const r=await run(handler,request({}, {method}));assert.equal(r.status,405);}
 for(const headers of[{Origin:'https://foreign.invalid'},{'Sec-Fetch-Site':'cross-site'},{'Sec-Fetch-Site':'same-site'}])assert.equal((await run(handler,request({plate:PLATE},{headers}))).status,403);noTraffic(s);
});
test('bearer syntax, JSON media type and content encoding fail before Auth or provider traffic',async t=>{
 const s=fixture(t),handler=createEncarIdHandler({lookup:s.lookup});for(const Authorization of['','Basic private','Bearer plaintext','Bearer a.b.c with-space'])assert.equal((await run(handler,request({plate:PLATE},{headers:{Authorization}}))).status,401);
 for(const headers of[{'Content-Type':'text/plain'},{'Content-Type':'multipart/form-data'},{'Content-Encoding':'gzip'}])assert.equal((await run(handler,request({plate:PLATE},{headers}))).status,415);noTraffic(s);
});
test('only plate, optional VIN and explicit diagnostic fields are accepted; malformed, extra, legacy and arbitrary URL inputs are rejected',async t=>{
 const s=fixture(t),handler=createEncarIdHandler({lookup:s.lookup});for(const body of[null,[],{},'string',{plate:12},{plate:''},{plate:'not-a-plate'},{plate:'12가3456',candidateIds:['43123456']},{plate:PLATE,carId:'car-a'},{plate:PLATE,url:'https://arbitrary.invalid'},{plate:PLATE,make:'현대'},{plate:'가'.repeat(41)}]){const r=await run(handler,request(body));assert.equal(r.status,400,JSON.stringify(body));}
 assert.equal((await run(handler,request(null,{raw:'{broken'}))).status,400);noTraffic(s);
});
test('both declared and actual payload sizes are bounded to 2048 bytes before authentication',async t=>{
 const s=fixture(t),handler=createEncarIdHandler({lookup:s.lookup});for(const headers of[{'Content-Length':'2049'},{'Content-Length':'nonnumeric'}])assert.equal((await run(handler,request({plate:PLATE},{headers}))).status,413);
 assert.equal((await run(handler,request({plate:'가'.repeat(700)}))).status,413);assert.equal((await run(handler,request({plate:'가'.repeat(700)},{headers:{'Content-Length':'0'}}))).status,413);noTraffic(s);
});
test('normalization retains the full Korean plate and never sends formatting or extra request fields upstream',async t=>{
 const s=fixture(t),r=await run(createEncarIdHandler({lookup:s.lookup}),request({plate:' １２가-３４５６ '}));assert.equal(r.status,200);assert.equal(r.body.plate,PLATE);assert.equal(r.body.id,'43123456');
});
test('invalid server configuration never directs authentication tokens to a user supplied host',async t=>{
 const s=fixture(t),handler=createEncarIdHandler({lookup:s.lookup});for(const env of[{...ENV,SUPABASE_URL:'https://foreign.invalid'},{...ENV,SUPABASE_URL:'http://encar-id-fixture.supabase.co'},{...ENV,SUPABASE_PUBLISHABLE_KEY:''}])assert.equal((await run(handler,request(),env)).status,503);noTraffic(s);
});
test('request cancellation aborts a pending provider and never starts another one',async t=>{
 const controller=new AbortController();const s=fixture(t,{lookup:({signal})=>{queueMicrotask(()=>controller.abort());return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')),{once:true}));}});
 const r=await run(createEncarIdHandler({lookup:s.lookup}),request({plate:PLATE},{signal:controller.signal}));assert.equal(r.status,408);assert.equal(r.body.code,'REQUEST_ABORTED');assert.deepEqual(s.providers,['overseas']);assert.equal(s.calls.length,2);
});

test('the explicit simple diagnostic checks Auth and membership first and returns a report without applying an advertisement',async t=>{
 for(const role of ['admin','dealer','accountant']){
  const s=fixture(t,{members:[{...member,role}]}),r=await run(createEncarIdHandler({lookup:s.lookup,probe:s.probe}),request({plate:' １２가-３４５６ ',diagnostic:'simple'}));
  assert.equal(r.status,200);assert.deepEqual(r.body,{ok:true,status:'diagnostic',report:report()});assert.equal(s.calls.length,2);assert.equal(s.probes.length,1);assert.equal(s.probes[0].env,ENV);assert.deepEqual(s.providers,[]);
  for(const value of [PLATE,TOKEN,USER,COMPANY,'sourceUrl','sellerPhone','priceWon'])assert(!JSON.stringify(r.body).includes(value));assert(!Object.hasOwn(r.body,'id'));assert.equal(r.response.headers.get('X-Snote-Lookup-Stage'),'verification');
 }
});

test('simple diagnostic reports cannot run through rejected bodies, public GET, foreign origins or unauthorized accounts',async t=>{
 const s=fixture(t),handler=createEncarIdHandler({lookup:s.lookup,probe:s.probe});
 for(const body of [{diagnostic:'simple'},{plate:PLATE,diagnostic:'other'},{plate:PLATE,diagnostic:true},{plate:PLATE,diagnostic:null},{plate:PLATE,diagnostic:'simple',url:'https://private.invalid'},{plate:PLATE,diagnostic:'simple',candidateIds:['43123456']}])assert.equal((await run(handler,request(body))).status,400);
 for(const [headers,status]of [[{Authorization:''},401],[{Origin:'https://foreign.invalid'},403],[{'Sec-Fetch-Site':'cross-site'},403]])assert.equal((await run(handler,request({plate:PLATE,diagnostic:'simple'},{headers}))).status,status);
 const get=await run(handler,request({}, {method:'GET',headers:{Authorization:''}}));assert.equal(get.status,200);assert(!('report'in get.body));noTraffic(s);
 for(const [config,status,authCalls]of [[{user:{id:USER,is_anonymous:true}},401,1],[{members:[]},403,2],[{members:[{...member,active:false}]},403,2],[{members:[{...member,role:'viewer'}]},403,2]]){
  const denied=fixture(t,config),r=await run(createEncarIdHandler({lookup:denied.lookup,probe:denied.probe}),request({plate:PLATE,diagnostic:'simple'}));assert.equal(r.status,status);assert.equal(denied.calls.length,authCalls);assert.deepEqual(denied.probes,[]);assert.deepEqual(denied.providers,[]);assert(!('report'in r.body));
 }
});

test('normal lookup success and failure never invoke the diagnostic probe or change their result semantics',async t=>{
 for(const outcome of ['found','error']){
  const s=fixture(t,{lookup:outcome==='error'?()=>{throw Object.assign(Error('PRIVATE_FAILURE'),{code:'SEARCH_NO_CANDIDATE'});}:undefined}),r=await run(createEncarIdHandler({lookup:s.lookup,probe:s.probe}));
  assert.equal(r.status,outcome==='found'?200:422);assert.equal(r.body.status,outcome==='found'?'found':'error');assert.deepEqual(s.providers,['overseas']);assert.deepEqual(s.probes,[]);assert(!('report'in r.body));if(outcome==='error')assert.equal(r.body.code,'SEARCH_NO_CANDIDATE');
 }
});

test('diagnostic reports whitelist only fixed outcomes, bounded counts, HTTP status and a confirmed numeric ID',async t=>{
 const good=report(),failure={code:'SEARCH_AUTH_FAILED',stage:'search',counts:{searchRequests:1,searchResults:0,candidateIds:0,nativeRequests:0,verifiedIds:0},upstreamStatus:401};
 for(const input of [good,failure,{...failure,id:'PRIVATE_ID',upstreamStatus:'401'}]){
  const s=fixture(t,{probe:()=>({...input,plate:PLATE,token:TOKEN,sourceUrl:'https://private.invalid',error:'PRIVATE_PROVIDER_BODY',counts:{...input.counts,rawText:'PRIVATE_OCR'}})}),r=await run(createEncarIdHandler({lookup:s.lookup,probe:s.probe}),request({plate:PLATE,diagnostic:'simple'}));
  assert.equal(r.status,200);assert.equal(r.body.status,'diagnostic');assert.equal(r.body.report.code,input.code);assert.deepEqual(r.body.report.counts,input.counts);assert.deepEqual(s.providers,[]);assert(!JSON.stringify(r.body).includes('PRIVATE'));assert(!JSON.stringify(r.body).includes(PLATE));assert(!JSON.stringify(r.body).includes(TOKEN));
  if(input.code==='FOUND')assert.equal(r.body.report.id,good.id);else assert(!('id'in r.body.report));if(typeof input.upstreamStatus!=='number')assert(!('upstreamStatus'in r.body.report));
 }
 const invalid=[null,[],{}, {...good,code:'PRIVATE_VENDOR_ERROR'}, {...good,stage:'PRIVATE_STAGE'}, {...good,id:43123456}, {...good,id:'00000000'}, {...good,stage:'search'}, {...good,counts:{...good.counts,verifiedIds:0}},...Object.keys(good.counts).flatMap(key=>[-1,0.5,99,'1'].map(value=>({...good,counts:{...good.counts,[key]:value}})))];
 for(const value of invalid){
  const s=fixture(t,{probe:()=>value}),r=await run(createEncarIdHandler({probe:s.probe}),request({plate:PLATE,diagnostic:'simple'}));assert.equal(r.status,200);assert.deepEqual(r.body,{ok:true,status:'diagnostic',report:{code:'REPORT_UNAVAILABLE',stage:'verification',counts:{searchRequests:0,searchResults:0,candidateIds:0,nativeRequests:0,verifiedIds:0}}});assert.deepEqual(s.providers,[]);
 }
 const throwing=fixture(t,{probe:()=>{throw Error('PRIVATE_TOKEN https://private.invalid');}}),r=await run(createEncarIdHandler({probe:throwing.probe}),request({plate:PLATE,diagnostic:'simple'}));assert.equal(r.status,200);assert.equal(r.body.report.code,'REPORT_UNAVAILABLE');assert(!JSON.stringify(r.body).includes('PRIVATE'));
 let reads=0;const changing=fixture(t,{probe:()=>({...report(),get code(){return reads++===0?'FOUND':'PRIVATE_LATE_CODE';}})}),stable=await run(createEncarIdHandler({probe:changing.probe}),request({plate:PLATE,diagnostic:'simple'}));assert.equal(stable.body.report.code,'FOUND');assert.equal(reads,1);assert(!JSON.stringify(stable.body).includes('PRIVATE'));
});

test('seven initial plus two global Search requests fit both report modes while a tenth request is rejected',async t=>{
 for(const searchRequests of [2,7,9,10]){
  const value=unresolved({counts:{searchRequests,searchResults:15,candidateIds:0,nativeRequests:0,verifiedIds:0},observations:Array.from({length:20},(_,i)=>observation({pageIndex:i%15,phase:i<15?'search':'extract'}))}),s=fixture(t,{probe:()=>value});
  const diagnostic=await run(createEncarIdHandler({probe:s.probe}),request({plate:PLATE,diagnostic:'simple'}));assert.equal(diagnostic.status,200);assert.equal(diagnostic.body.report.code,searchRequests===10?'REPORT_UNAVAILABLE':'ENCAR_ID_UNVERIFIED');if(searchRequests!==10)assert.deepEqual(diagnostic.body.report,value);assert.equal(s.probes.length,1);assert.deepEqual(s.providers,[]);
  const normalState=fixture(t,{lookup:()=>{throw Object.assign(Error('PRIVATE_FAILURE'),{code:'ENCAR_ID_UNVERIFIED',report:value});}}),normal=await run(createEncarIdHandler({lookup:normalState.lookup}));assert.equal(normal.status,422);assert.equal(normal.body.code,'ENCAR_ID_UNVERIFIED');if(searchRequests===10)assert(!('report'in normal.body));else assert.deepEqual(normal.body.report,value);assert.deepEqual(normalState.probes,[]);assert.deepEqual(normalState.providers,['overseas']);assert.deepEqual(normalState.searches,[]);assert.deepEqual(normalState.extracts,[]);assert(!JSON.stringify(normal.body).includes('PRIVATE'));
 }
});

test('source Search outcomes retain bounded completion and failure facts without provider data',async t=>{
 const inputs=[searchOutcome({results:3,elapsedMs:0,upstreamStatus:206}),searchOutcome({outcome:'timeout',results:0,elapsedMs:20000}),searchOutcome({outcome:'network_error',results:0,upstreamStatus:undefined}),searchOutcome({outcome:'http_error',results:0,upstreamStatus:429}),searchOutcome({outcome:'invalid_response',results:0}),searchOutcome({outcome:'aborted',results:0,elapsedMs:45000})];
 for(const row of inputs){
  const expected=unresolved({code:'SEARCH_UNAVAILABLE',searches:[row]}),s=fixture(t,{probe:()=>({...expected,searches:[{...row,url:'https://private.invalid/?key=PRIVATE_KEY',host:'private.invalid',plate:PLATE,rawText:'PRIVATE_BODY',error:'PRIVATE_EXCEPTION',token:TOKEN}]})}),r=await run(createEncarIdHandler({probe:s.probe}),request({plate:PLATE,diagnostic:'simple'}));assert.equal(r.status,200);assert.deepEqual(r.body.report,JSON.parse(JSON.stringify(expected)));for(const value of ['PRIVATE',PLATE,TOKEN,'private.invalid'])assert(!JSON.stringify(r.body).includes(value));assert.deepEqual(s.providers,[]);
 }
 const rows=['trust','senat','autopotok','alokar','makina'].map((source,index)=>searchOutcome({source,results:index%4,elapsedMs:45000})),expected=unresolved({code:'SEARCH_UNAVAILABLE',searches:rows}),s=fixture(t,{lookup:()=>{throw Object.assign(Error('PRIVATE_PROVIDER'),{code:'SEARCH_UNAVAILABLE',report:{...expected,searches:rows.map(row=>({...row,url:'https://private.invalid',rawText:'PRIVATE_BODY'}))}});}}),r=await run(createEncarIdHandler({lookup:s.lookup,probe:s.probe}));assert.equal(r.status,502);assert.equal(r.body.code,'SEARCH_UNAVAILABLE');assert.deepEqual(r.body.report,expected);assert(!('id'in r.body));assert.deepEqual(s.probes,[]);assert.equal(s.calls.length,2);assert(new TextEncoder().encode(JSON.stringify(r.body)).byteLength<=16384);assert(!JSON.stringify(r.body).includes('PRIVATE'));
});

test('malformed, excessive or inconsistent Search outcome rows cannot enter either report mode',async t=>{
 const row=searchOutcome(),invalid=[null,{},[null],[[]],[row,row],Array.from({length:6},()=>row),...[{source:'PRIVATE_SOURCE'},{source:'https://private.invalid'},{outcome:'PRIVATE_OUTCOME'},{results:-1},{results:OVERSEAS_LOOKUP_LIMITS.sourceResults+1},{results:0.5},{results:'1'},{outcome:'timeout',results:1},{elapsedMs:-1},{elapsedMs:45001},{elapsedMs:1.5},{elapsedMs:'1'},{elapsedMs:NaN},{elapsedMs:Infinity},{upstreamStatus:199},{upstreamStatus:300},{upstreamStatus:600},{upstreamStatus:'200'},{upstreamStatus:200.5},{upstreamStatus:null}].map(extra=>[{...row,...extra}])];
 for(const key of ['source','outcome','results','elapsedMs']){const missing={...row};delete missing[key];invalid.push([missing]);}
 for(const searches of invalid){const s=fixture(t,{probe:()=>unresolved({searches})}),r=await run(createEncarIdHandler({probe:s.probe}),request({plate:PLATE,diagnostic:'simple'}));assert.equal(r.status,200);assert.equal(r.body.report.code,'REPORT_UNAVAILABLE');assert(!('searches'in r.body.report));assert(!JSON.stringify(r.body).includes('PRIVATE'));}
 const s=fixture(t,{lookup:()=>{throw Object.assign(Error('PRIVATE_FAILURE'),{code:'SEARCH_UNAVAILABLE',report:unresolved({code:'SEARCH_UNAVAILABLE',searches:[{...row,elapsedMs:45001}]})});}}),r=await run(createEncarIdHandler({lookup:s.lookup}));assert.equal(r.status,502);assert.equal(r.body.code,'SEARCH_UNAVAILABLE');assert(!('report'in r.body));assert(!JSON.stringify(r.body).includes('PRIVATE'));
});

test('unverified public candidate IDs survive both report modes without becoming an advertisement result',async t=>{
 const sources=['trust','senat','autopotok','alokar','makina'],cases=[[],sources.map((source,index)=>({id:String(43123456+index),source})),Array.from({length:6},(_,index)=>({id:String(43123456+index),source:sources[index%5]}))];
 for(const candidates of cases)for(const diagnostic of [true,false]){
  const expected=unresolved({counts:{searchRequests:7,searchResults:15,candidateIds:candidates.length,nativeRequests:0,verifiedIds:0},candidates}),unsafe={...expected,plate:PLATE,sourceUrl:'https://private.invalid',candidates:candidates.map(row=>({...row,url:'https://private.invalid/?token=PRIVATE_TOKEN',plate:PLATE,vin:'PRIVATE_VIN',rawText:'PRIVATE_BODY',secret:TOKEN}))},s=fixture(t,{probe:()=>unsafe,lookup:()=>{throw Object.assign(Error('PRIVATE_PROVIDER'),{code:'ENCAR_ID_UNVERIFIED',report:unsafe});}}),r=await run(createEncarIdHandler({lookup:s.lookup,probe:s.probe}),request(diagnostic?{plate:PLATE,diagnostic:'simple'}:{plate:PLATE}));
  assert.equal(r.status,diagnostic?200:422);assert.equal(r.body.status,diagnostic?'diagnostic':'error');assert.deepEqual(r.body.report,expected);assert.equal(r.body.report.code,'ENCAR_ID_UNVERIFIED');assert.equal(r.body.report.counts.nativeRequests,0);assert.equal(r.body.report.counts.verifiedIds,0);assert.deepEqual(r.body.report.checks,[]);assert(!('id'in r.body));assert(!('id'in r.body.report));assert(!('provider'in r.body));assert(!('plate'in r.body));for(const value of ['PRIVATE',PLATE,TOKEN,'private.invalid'])assert(!JSON.stringify(r.body).includes(value));assert.equal(s.calls.length,2);assert.equal(s.probes.length,diagnostic?1:0);assert.equal(s.providers.length,diagnostic?0:1);assert.deepEqual(s.searches,[]);assert.deepEqual(s.extracts,[]);assert(new TextEncoder().encode(JSON.stringify(r.body)).byteLength<=16384);
 }
 let reads=0;const changing={source:'autopotok',get id(){return reads++===0?'43123456':'PRIVATE_LATE_ID';}},s=fixture(t,{probe:()=>unresolved({counts:{searchRequests:1,searchResults:1,candidateIds:1,nativeRequests:0,verifiedIds:0},candidates:[changing]})}),r=await run(createEncarIdHandler({probe:s.probe}),request({plate:PLATE,diagnostic:'simple'}));assert.deepEqual(r.body.report.candidates,[{id:'43123456',source:'autopotok'}]);assert.equal(reads,1);assert(!JSON.stringify(r.body).includes('PRIVATE'));
});

test('malformed candidate IDs, source names, duplicate IDs and excessive lists cannot enter reports',async t=>{
 const row={id:'43123456',source:'autopotok'},invalid=[null,{},[null],[[]],[row,row],[row,{...row,source:'trust'}],Array.from({length:7},(_,index)=>({...row,id:String(43123456+index)})),...[{id:43123456},{id:null},{id:'00000000'},{id:'12345'},{id:'1'.repeat(13)},{id:'43123456/../../private'},{id:'https://private.invalid/43123456'},{id:'４３１２３４５６'},{source:'PRIVATE_SOURCE'},{source:'https://autopotok.kg'},{source:null}].map(extra=>[{...row,...extra}])];
 for(const key of ['id','source']){const missing={...row};delete missing[key];invalid.push([missing]);}
 for(const candidates of invalid){const s=fixture(t,{probe:()=>unresolved({counts:{searchRequests:7,searchResults:15,candidateIds:6,nativeRequests:0,verifiedIds:0},candidates})}),r=await run(createEncarIdHandler({probe:s.probe}),request({plate:PLATE,diagnostic:'simple'}));assert.equal(r.status,200);assert.equal(r.body.report.code,'REPORT_UNAVAILABLE');assert(!('candidates'in r.body.report));assert(!('id'in r.body.report));assert(!JSON.stringify(r.body).includes('PRIVATE'));}
 const inconsistent=fixture(t,{probe:()=>unresolved({candidates:[row]})}),diagnostic=await run(createEncarIdHandler({probe:inconsistent.probe}),request({plate:PLATE,diagnostic:'simple'}));assert.equal(diagnostic.body.report.code,'REPORT_UNAVAILABLE');assert(!('candidates'in diagnostic.body.report));
 const s=fixture(t,{lookup:()=>{throw Object.assign(Error('PRIVATE_FAILURE'),{code:'ENCAR_ID_UNVERIFIED',report:unresolved({candidates:[row]})});}}),r=await run(createEncarIdHandler({lookup:s.lookup}));assert.equal(r.status,422);assert.equal(r.body.code,'ENCAR_ID_UNVERIFIED');assert(!('report'in r.body));assert(!JSON.stringify(r.body).includes('PRIVATE'));
});

test('authentication rejection and cancellation never expose candidate or source-link reports or permit late results',async t=>{
 const candidateReport=unresolved({counts:{searchRequests:1,searchResults:1,candidateIds:1,nativeRequests:0,verifiedIds:0},candidates:[{id:'43123456',source:'autopotok'}],sourceLinks:[{source:'senat',url:'https://senatcars.ru/search?q=synthetic'}]});
 for(const diagnostic of [false,true]){
  const denied=fixture(t,{authResponse:()=>json({message:'PRIVATE_AUTH'},401),probe:()=>candidateReport,lookup:()=>{throw Object.assign(Error('PRIVATE_PROVIDER'),{code:'ENCAR_ID_UNVERIFIED',report:candidateReport});}}),response=await run(createEncarIdHandler({lookup:denied.lookup,probe:denied.probe}),request(diagnostic?{plate:PLATE,diagnostic:'simple'}:{plate:PLATE}));assert.equal(response.status,401);assert(!('report'in response.body));assert(!('candidates'in response.body));assert.deepEqual(denied.providers,[]);assert.deepEqual(denied.probes,[]);
  let settle;const held=new Promise((resolve,reject)=>settle=()=>diagnostic?resolve(candidateReport):reject(Object.assign(Error('PRIVATE_LATE'),{code:'ENCAR_ID_UNVERIFIED',report:candidateReport}))),controller=new AbortController(),s=fixture(t,{lookup:()=>held,probe:()=>held}),waiting=run(createEncarIdHandler({lookup:s.lookup,probe:s.probe}),request(diagnostic?{plate:PLATE,diagnostic:'simple'}:{plate:PLATE},{signal:controller.signal}));await until(()=>s.providers.length+s.probes.length===1);controller.abort();const cancelled=await waiting;assert.equal(cancelled.status,408);assert.equal(cancelled.body.code,'REQUEST_ABORTED');assert(!('report'in cancelled.body));assert(!('candidates'in cancelled.body));const snapshot=JSON.stringify(cancelled.body);settle();await new Promise(resolve=>setImmediate(resolve));assert.equal(JSON.stringify(cancelled.body),snapshot);assert(!JSON.stringify(cancelled.body).includes('43123456'));
 }
});

test('public Senat Search links retain their original page URL in diagnostic and normal error reports without becoming an ID',async t=>{
 const links=[{source:'senat',url:'https://senatcars.ru/search?q=synthetic%2Fvehicle#results'},{source:'senat',url:'http://senatcars.ru/china/search?page=2#list'},{source:'senat',url:'https://senatcars.ru/china/%D1%82%D0%B5%D1%81%D1%82?q=%2Fstock%2Fa'}];
 for(const sourceLinks of [[],links.slice(0,1),links])for(const diagnostic of [true,false]){
  const expected=unresolved({code:'SEARCH_NO_CANDIDATE',stage:'search',counts:{searchRequests:5,searchResults:sourceLinks.length,candidateIds:0,nativeRequests:0,verifiedIds:0},sourceLinks}),unsafe={...expected,sourceLinks:sourceLinks.map(row=>({...row,token:TOKEN,rawText:'PRIVATE_BODY',plate:PLATE,id:'43999999'}))},s=fixture(t,{probe:()=>unsafe,lookup:()=>{throw Object.assign(Error('PRIVATE_PROVIDER'),{code:'SEARCH_NO_CANDIDATE',report:unsafe});}}),r=await run(createEncarIdHandler({lookup:s.lookup,probe:s.probe}),request(diagnostic?{plate:PLATE,diagnostic:'simple'}:{plate:PLATE}));assert.equal(r.status,diagnostic?200:422);assert.deepEqual(r.body.report,expected);assert(!('id'in r.body));assert(!('id'in r.body.report));assert(!('provider'in r.body));assert.deepEqual(s.searches,[]);assert.deepEqual(s.extracts,[]);for(const value of ['PRIVATE',TOKEN,PLATE,'43999999'])assert(!JSON.stringify(r.body).includes(value));
 }
 const canonical=fixture(t,{probe:()=>unresolved({sourceLinks:[{source:'senat',url:'https://senatcars.ru'}]})}),r=await run(createEncarIdHandler({probe:canonical.probe}),request({plate:PLATE,diagnostic:'simple'}));assert.deepEqual(r.body.report.sourceLinks,[{source:'senat',url:'https://senatcars.ru/'}]);
});

test('unsafe Senat link URLs, canonical duplicates and inconsistent result counts cannot enter reports',async t=>{
 const row={source:'senat',url:'https://senatcars.ru/search?q=synthetic'},urls=['https://foreign.invalid/search','https://senatcars.ru.private.invalid/search','https://private.invalid@senatcars.ru/search','https://senatcars.ru:443/search','http://senatcars.ru:80/search','javascript:alert(1)','https://senatcars.ru/\\private','https://senatcars.ru/%ZZ','https://senatcars.ru/%','https://senatcars.ru/search?token=PRIVATE_TOKEN','https://senatcars.ru/search?%74oken=PRIVATE_TOKEN','https://senatcars.ru/search?password=PRIVATE_PASSWORD','https://senatcars.ru/search?api_key=PRIVATE_KEY','https://senatcars.ru/search\n?q=private','https://senatcars.ru/'+ 'x'.repeat(2048)],invalid=[null,{},[null],[[]],[row,row],[{source:'senat',url:'https://senatcars.ru'},{source:'senat',url:'https://senatcars.ru/'}],Array.from({length:4},(_,i)=>({source:'senat',url:'https://senatcars.ru/search?page='+i})),[{...row,source:'autopotok'}],[{...row,source:'PRIVATE_SOURCE'}],[{source:'senat'}],[{url:row.url}],...urls.map(url=>[{source:'senat',url}])];
 for(const sourceLinks of invalid){const s=fixture(t,{probe:()=>unresolved({sourceLinks})}),r=await run(createEncarIdHandler({probe:s.probe}),request({plate:PLATE,diagnostic:'simple'}));assert.equal(r.status,200);assert.equal(r.body.report.code,'REPORT_UNAVAILABLE');assert(!('sourceLinks'in r.body.report));assert(!JSON.stringify(r.body).includes('PRIVATE'));}
 const inconsistent=unresolved({code:'SEARCH_NO_CANDIDATE',stage:'search',counts:{searchRequests:5,searchResults:0,candidateIds:0,nativeRequests:0,verifiedIds:0},sourceLinks:[row]}),s=fixture(t,{lookup:()=>{throw Object.assign(Error('PRIVATE_FAILURE'),{code:'SEARCH_NO_CANDIDATE',report:inconsistent});}}),r=await run(createEncarIdHandler({lookup:s.lookup}));assert.equal(r.status,422);assert.equal(r.body.code,'SEARCH_NO_CANDIDATE');assert(!('report'in r.body));assert(!JSON.stringify(r.body).includes('PRIVATE'));
});

test('three long source links survive both response budgets by trimming only trailing optional observations',async t=>{
 const links=Array.from({length:3},(_,i)=>{const prefix='https://senatcars.ru/search?q=',suffix='&page='+i+'#results';return Object.freeze({source:'senat',url:prefix+'x'.repeat(2048-prefix.length-suffix.length)+suffix});}),candidates=Array.from({length:6},(_,i)=>Object.freeze({id:String(999999999999-i),source:'autopotok'})),checks=candidates.map(({id})=>Object.freeze({id,code:'ENCAR_STATE_MISSING',stateShape:'overseas_page',preloadedMarker:false,nextDataMarker:false})),observations=Array.from({length:21},(_,i)=>Object.freeze(observation({pageIndex:15,phase:i<16?'search':'extract',rawPlate:'multiple',indexedPlate:'multiple',origin:'conflicting',reason:'indexed_field_unmatched',urlId:'999999999999'}))),sources=['trust','senat','autopotok','alokar','makina'].map(source=>Object.freeze(sourceRow(source,source==='trust'?{pages:16,rawPages:16,plateMatchedPages:16,explicitIdPages:16,photoIdPages:16,extractedPages:5,failedExtractPages:5}:{}))),searches=['trust','senat','autopotok','alokar','makina'].map(source=>Object.freeze(searchOutcome({source,results:3,elapsedMs:45000}))),input=Object.freeze(unresolved({counts:Object.freeze({searchRequests:7,searchResults:16,candidateIds:6,nativeRequests:6,verifiedIds:0}),checks:Object.freeze(checks),sources:Object.freeze(sources),searches:Object.freeze(searches),candidates:Object.freeze(candidates),observations:Object.freeze(observations),sourceLinks:Object.freeze(links)})),snapshot=JSON.stringify(input);assert(new TextEncoder().encode(snapshot).byteLength>15000,'Fixture must exercise optional-observation trimming');
 for(const diagnostic of [true,false]){const s=fixture(t,{probe:()=>input,lookup:()=>{throw Object.assign(Error('bounded report'),{code:'ENCAR_ID_UNVERIFIED',report:input});}}),r=await run(createEncarIdHandler({lookup:s.lookup,probe:s.probe}),request(diagnostic?{plate:PLATE,diagnostic:'simple'}:{plate:PLATE}));assert.equal(r.status,diagnostic?200:422);assert.equal(r.body.report.code,input.code);assert.deepEqual(r.body.report.sourceLinks,links);assert.deepEqual(r.body.report.candidates,candidates);assert.deepEqual(r.body.report.counts,input.counts);assert.deepEqual(r.body.report.checks,checks);assert.deepEqual(r.body.report.sources,sources);assert.deepEqual(r.body.report.searches,searches);assert(r.body.report.observations.length<21);assert.deepEqual(r.body.report.observations,observations.slice(0,r.body.report.observations.length));assert(new TextEncoder().encode(JSON.stringify(r.body.report)).byteLength<=15000);assert(new TextEncoder().encode(JSON.stringify(r.body)).byteLength<=16384);assert.equal(JSON.stringify(input),snapshot);}
});

test('a non-detail Senat Search result returns its original URL with no ID, extraction, saved advertisement or queries beyond the bounded fallback',async t=>{
 const url='https://senatcars.ru/china/search?q=synthetic%2Fvehicle#results',held=[],s=fixture(t,{foreignFlow:true,telemetry:true,searchResponse:host=>json({results:host==='senatcars.ru'?[{url,title:'Synthetic public Search result',raw_content:'PRIVATE_PROVIDER_BODY'}]:[]})}),response=await onRequest({request:request(),env:{...ENV,TAVILY_API_KEY:'synthetic-search-secret',SUPABASE_SERVICE_ROLE_KEY:'synthetic-service-key'},waitUntil(promise){held.push(promise);}}),body=await response.json();await Promise.all(held);assert.equal(response.status,422);assert.equal(body.code,'SEARCH_NO_CANDIDATE');assert.deepEqual(body.report.sourceLinks,[{source:'senat',url}]);assert.deepEqual(body.report.counts,{searchRequests:9,searchResults:1,candidateIds:0,nativeRequests:0,verifiedIds:0});assert(body.report.sources.every(row=>row.pages===0));assert.deepEqual(body.report.checks,[]);assert(!('candidates'in body.report));assert(!('id'in body));assert(!('id'in body.report));assert.equal(s.searches.length,9);assert.equal(s.extracts.length,0);assert.deepEqual(s.probes,[]);assert.equal(s.calls.length,2);assert.equal(s.events.length,1);assert.equal(s.events[0].ok,false);assert.equal(s.events[0].adId,null);assert.equal(s.events[0].httpStatus,422);assert(!JSON.stringify(body).includes('PRIVATE'));
});

test('optional source counters retain only fixed publisher names and bounded aggregate outcomes',async t=>{
 const empty=['trust','senat','autopotok','alokar','makina'].map(value=>sourceRow(value)),sources=empty.map(row=>row.source==='senat'?sourceRow('senat',{pages:2,rawPages:2,plateMatchedPages:1,extractedPages:2,failedExtractPages:1}):row.source==='autopotok'?sourceRow('autopotok',{pages:1,rawPages:1,extractedPages:1,failedExtractPages:1}):row);
 const failure={code:'ENCAR_ID_UNVERIFIED',stage:'verification',counts:{searchRequests:2,searchResults:3,candidateIds:0,nativeRequests:0,verifiedIds:0},checks:[],upstreamStatus:200,sources};
 const overlap={...failure,counts:{...failure.counts,searchResults:16},sources:[sourceRow('trust',{pages:16,rawPages:16,plateMatchedPages:16,explicitIdPages:16,photoIdPages:16,extractedPages:5,failedExtractPages:5})]};
 for(const expected of [failure,overlap,{...report(),sources:[sourceRow('trust',{pages:1,rawPages:1,plateMatchedPages:1,explicitIdPages:1})]},{...failure,sources:[]}]){
  const s=fixture(t,{probe:()=>({...expected,sources:expected.sources.map(row=>({...row,url:'https://private.invalid/?token=PRIVATE_TOKEN',plate:PLATE,vin:'PRIVATE_VIN',rawText:'PRIVATE_BODY',id:'43999999'}))})}),r=await run(createEncarIdHandler({probe:s.probe}),request({plate:PLATE,diagnostic:'simple'}));
  assert.equal(r.status,200);assert.deepEqual(r.body,{ok:true,status:'diagnostic',report:expected});assert(!JSON.stringify(r.body).includes('PRIVATE'));assert(!JSON.stringify(r.body).includes(PLATE));assert(!JSON.stringify(r.body).includes('43999999'));assert.deepEqual(s.providers,[]);assert.deepEqual(s.events,[]);
 }
 let reads=0;const changing=sourceRow('trust',{pages:1});Object.defineProperty(changing,'source',{get(){return reads++===0?'trust':'PRIVATE_LATE_SOURCE';}});const s=fixture(t,{probe:()=>({...report(),sources:[changing]})}),r=await run(createEncarIdHandler({probe:s.probe}),request({plate:PLATE,diagnostic:'simple'}));assert.equal(r.body.report.sources[0].source,'trust');assert.equal(reads,1);assert(!JSON.stringify(r.body).includes('PRIVATE'));
});

test('malformed, duplicate, excessive or contradictory source counters produce a safe unavailable report',async t=>{
 const row=sourceRow('trust',{pages:1,rawPages:1,plateMatchedPages:1}),base={code:'ENCAR_ID_UNVERIFIED',stage:'verification',counts:{searchRequests:2,searchResults:1,candidateIds:0,nativeRequests:0,verifiedIds:0},checks:[]};
 const invalid=[null,{},[null],[[]],[{...row,source:'PRIVATE_SOURCE'}],[{...row,source:'https://private.invalid'}],[row,row],Array.from({length:6},()=>row),[{...row,rawPages:2}],[{...row,plateMatchedPages:2}],[{...row,explicitIdPages:2}],[{...row,photoIdPages:2}],[{...row,extractedPages:2}],[{...row,failedExtractPages:2}],...Object.keys(row).filter(key=>key!=='source').flatMap(key=>[-1,0.5,99,'1',false,null].map(value=>[{...row,[key]:value}]))];
 const missing={...row};delete missing.rawPages;invalid.push([missing]);
 for(const sources of invalid){const s=fixture(t,{probe:()=>({...base,sources})}),r=await run(createEncarIdHandler({probe:s.probe}),request({plate:PLATE,diagnostic:'simple'}));assert.equal(r.status,200);assert.equal(r.body.report.code,'REPORT_UNAVAILABLE');assert(!('sources'in r.body.report));assert(!('id'in r.body.report));assert(!JSON.stringify(r.body).includes('PRIVATE'));}
 for(const [searchResults,sources]of [[1,[row,sourceRow('senat',{pages:1})]],[6,[sourceRow('trust',{pages:5,extractedPages:5}),sourceRow('senat',{pages:1,extractedPages:1})]],[6,[sourceRow('trust',{pages:5,failedExtractPages:5}),sourceRow('senat',{pages:1,failedExtractPages:1})]]]){
  const s=fixture(t,{probe:()=>({...base,counts:{...base.counts,searchResults},sources})}),r=await run(createEncarIdHandler({probe:s.probe}),request({plate:PLATE,diagnostic:'simple'}));assert.equal(r.body.report.code,'REPORT_UNAVAILABLE');assert(!('sources'in r.body.report));
 }
});

test('cached legacy reports without source counters remain unchanged across checks',async t=>{
 const cached=Object.freeze({...report(),counts:Object.freeze(report().counts)}),s=fixture(t,{probe:()=>cached}),handler=createEncarIdHandler({probe:s.probe});
 for(let n=0;n<2;n++){const r=await run(handler,request({plate:PLATE,diagnostic:'simple'}));assert.equal(r.status,200);assert.deepEqual(r.body,{ok:true,status:'diagnostic',report:cached});assert(!('sources'in r.body.report));}assert(!('sources'in cached));assert.deepEqual(s.providers,[]);
});

test('same-run page observations preserve independent pre-identity conditions and strip private provider fields',async t=>{
 const observations=[observation(),observation({phase:'extract',rawPlate:'target',indexedPlate:'missing',indexedFieldMatched:true,indexedStandaloneMatched:true,origin:'encar',reason:'matched'}),...Array.from({length:19},(_,i)=>observation({source:i%2?'senat':'trust',pageIndex:15,phase:i%2?'extract':'search',rawPlate:['missing','target','other','multiple'][i%4],indexedPlate:['multiple','other','target','missing'][i%4],origin:['encar','other','missing','conflicting'][i%4],reason:['no_body','raw_plate_conflict','indexed_plate_missing','indexed_field_unmatched','origin_missing','origin_conflict','gallery_missing','id_missing','matched','page_conflict'][i%10]}))];
 const expected=unresolved({observations}),s=fixture(t,{probe:()=>({...expected,observations:observations.map(row=>({...row,plate:PLATE,otherPlate:'99나9999',url:'https://private.invalid/?token=PRIVATE_TOKEN',rawText:'PRIVATE_BODY',secret:TOKEN,id:'43999999'}))})}),r=await run(createEncarIdHandler({probe:s.probe}),request({plate:PLATE,diagnostic:'simple'}));
 assert.equal(r.status,200);assert.deepEqual(r.body,{ok:true,status:'diagnostic',report:expected});assert.equal(r.body.report.observations.length,21);assert.equal(r.body.report.observations[0].ciImagesPresent,true);assert.equal(r.body.report.observations[0].reason,'origin_missing');assert(!('id'in r.body.report));for(const value of ['PRIVATE',PLATE,'99나9999',TOKEN,'43999999'])assert(!JSON.stringify(r.body).includes(value));assert.deepEqual(s.providers,[]);
 // URL IDs are public hints only for the declared publisher route families.
 for(const source of ['alokar','makina']){const row=observation({source});delete row.urlId;const state=fixture(t,{probe:()=>unresolved({observations:[row]})}),result=await run(createEncarIdHandler({probe:state.probe}),request({plate:PLATE,diagnostic:'simple'}));assert.deepEqual(result.body.report.observations,[row]);}
});

test('invalid observation types, enums, bounds or malformed public IDs cannot enter a report',async t=>{
 const row=observation(),invalid=[null,{},[null],[[]],Array.from({length:OVERSEAS_LOOKUP_LIMITS.observations+1},()=>row),...[{source:'PRIVATE_SOURCE'},{pageIndex:-1},{pageIndex:OVERSEAS_LOOKUP_LIMITS.pages},{pageIndex:0.5},{pageIndex:'0'},{phase:'PRIVATE_PHASE'},{rawPlate:PLATE},{indexedPlate:'PRIVATE_PLATE'},{origin:'PRIVATE_ORIGIN'},{reason:'PRIVATE_REASON'},{urlId:'00000000'},{urlId:43123456},{urlId:'12345'},{urlId:'1'.repeat(13)}].map(extra=>[{...row,...extra}])];
 for(const field of ['indexedFieldMatched','indexedStandaloneMatched','rawContentPresent','indexedContentPresent','publisherIdHint','imageArrayPresent','ciImagesPresent','multiViewPresent'])for(const value of [undefined,null,0,'false'])invalid.push([{...row,[field]:value}]);
 for(const observations of invalid){const s=fixture(t,{probe:()=>unresolved({observations})}),r=await run(createEncarIdHandler({probe:s.probe}),request({plate:PLATE,diagnostic:'simple'}));assert.equal(r.status,200);assert.equal(r.body.report.code,'REPORT_UNAVAILABLE');assert(!('observations'in r.body.report));assert(!JSON.stringify(r.body).includes('PRIVATE'));assert.deepEqual(s.providers,[]);}
});

test('normal lookup failures reuse only their matching sanitized report without another provider or probe request',async t=>{
 for(const [code,status]of [['SEARCH_NO_CANDIDATE',422],['ENCAR_ID_UNVERIFIED',422],['ENCAR_AMBIGUOUS',409],['SEARCH_UNAVAILABLE',502],['SEARCH_AUTH_FAILED',502],['SEARCH_RATE_LIMITED',429]]){
  const expected=unresolved({code,observations:[observation()]});let reportReads=0;
  const failure=Object.assign(Error('PRIVATE_RAW_RESPONSE https://private.invalid'),{code,retryAfter:27});Object.defineProperty(failure,'report',{get(){reportReads++;return {...expected,plate:PLATE,id:'43999999',token:TOKEN,observations:expected.observations.map(row=>({...row,url:'https://private.invalid',rawText:'PRIVATE_BODY',otherPlate:'99나9999'}))};}});
  const s=fixture(t,{lookup:()=>{throw failure;}}),r=await run(createEncarIdHandler({lookup:s.lookup,probe:s.probe}));assert.equal(r.status,status);assert.equal(r.body.ok,false);assert.equal(r.body.status,'error');assert.equal(r.body.code,code);assert.deepEqual(r.body.report,expected);assert.equal(reportReads,1);assert(!('id'in r.body));assert(!('id'in r.body.report));assert.deepEqual(s.providers,['overseas']);assert.deepEqual(s.probes,[]);assert.deepEqual(s.searches,[]);assert.deepEqual(s.extracts,[]);assert.equal(s.calls.length,2);if(status===429)assert.equal(r.response.headers.get('Retry-After'),'27');for(const value of ['PRIVATE',PLATE,TOKEN,'99나9999','43999999'])assert(!JSON.stringify(r.body).includes(value));
 }
 const observations=Array.from({length:21},(_,i)=>observation({source:'autopotok',pageIndex:15,phase:i<16?'search':'extract',rawPlate:'multiple',indexedPlate:'multiple',origin:'conflicting',reason:'indexed_field_unmatched',urlId:'999999999999'})),candidates=Array.from({length:6},(_,i)=>({id:String(999999999999-i),source:'autopotok'})),s=fixture(t,{lookup:()=>{throw Object.assign(Error('bounded report'),{code:'ENCAR_ID_UNVERIFIED',report:unresolved({counts:{searchRequests:7,searchResults:16,candidateIds:6,nativeRequests:0,verifiedIds:0},observations,candidates})});}}),r=await run(createEncarIdHandler({lookup:s.lookup}));assert.equal(r.status,422);assert.equal(r.body.report.observations.length,21);assert.equal(r.body.report.candidates.length,6);assert(new TextEncoder().encode(JSON.stringify(r.body)).byteLength<=16384);
});

test('mismatched or malformed lookup reports never replace errors and authentication or cancellation never exposes one',async t=>{
 for(const value of [unresolved({code:'SEARCH_NO_CANDIDATE'}),report(),unresolved({observations:[observation({reason:'PRIVATE_REASON'})]}),null]){
  const s=fixture(t,{lookup:()=>{throw Object.assign(Error('PRIVATE_FAILURE'),{code:'ENCAR_ID_UNVERIFIED',report:value});}}),r=await run(createEncarIdHandler({lookup:s.lookup,probe:s.probe}));assert.equal(r.status,422);assert.equal(r.body.code,'ENCAR_ID_UNVERIFIED');assert(!('report'in r.body));assert.deepEqual(s.probes,[]);assert(!JSON.stringify(r.body).includes('PRIVATE'));
 }
 for(const [code,status]of [['AUTH_UNAVAILABLE',502],['AUTH_FAILED',401],['STAFF_REQUIRED',403],['REQUEST_ABORTED',408],['REQUEST_TIMEOUT',504],['SEARCH_NOT_CONFIGURED',503]]){
  let reads=0;const failure=Object.assign(Error('PRIVATE_FAILURE'),{code});Object.defineProperty(failure,'report',{get(){reads++;throw Error('PRIVATE_REPORT');}});const s=fixture(t,{lookup:()=>{throw failure;}}),r=await run(createEncarIdHandler({lookup:s.lookup}));assert.equal(r.status,status);assert.equal(r.body.code,code);assert(!('report'in r.body));assert.equal(reads,0);assert.deepEqual(s.providers,['overseas']);
 }
 const controller=new AbortController(),s=fixture(t,{lookup:()=>{controller.abort();throw Object.assign(Error('PRIVATE_CANCELLED_REPORT'),{code:'ENCAR_ID_UNVERIFIED',report:unresolved({observations:[observation()]})});}}),r=await run(createEncarIdHandler({lookup:s.lookup}),request({plate:PLATE},{signal:controller.signal}));assert.equal(r.status,408);assert.equal(r.body.code,'REQUEST_ABORTED');assert(!('report'in r.body));assert(!JSON.stringify(r.body).includes('PRIVATE'));
});

test('completed native diagnostic checks expose only bounded public IDs, fixed reasons and state markers',async t=>{
 const check=(code,id='43123456')=>({id,code,upstreamStatus:200,stateShape:code==='FOUND'?'official_json':'preloaded',preloadedMarker:code!=='FOUND',nextDataMarker:false});
 const checked=(checks,overrides={})=>({code:'ENCAR_ID_UNVERIFIED',stage:'verification',counts:{searchRequests:1,searchResults:1,candidateIds:checks.length,nativeRequests:checks.length,verifiedIds:checks.filter(value=>value.code==='FOUND').length},checks,...overrides});
 const cases=[
  {...report(),checks:[check('FOUND')]},
  ...['ENCAR_ID_MISMATCH','ENCAR_PLATE_MISMATCH','ENCAR_DUMMY','ENCAR_NOT_ADVERTISING','ENCAR_STATUS_UNVERIFIED','ENCAR_STATE_MISSING','ENCAR_ACCESS_BLOCKED','ENCAR_RATE_LIMITED','ENCAR_UNAVAILABLE'].map(code=>checked([check(code)])),
  checked([{...check('ENCAR_STATE_MISSING'),stateShape:'next_data',preloadedMarker:false,nextDataMarker:true}]),
  checked([{...check('ENCAR_STATUS_UNVERIFIED'),stateShape:'official_json',preloadedMarker:false}]),
  {...report(),checks:[{...check('FOUND'),stateShape:'overseas_page'}]},
  checked([{...check('ENCAR_STATE_MISSING'),stateShape:'overseas_page',preloadedMarker:false}]),
  checked([{...check('ENCAR_STATE_MISSING'),stateShape:'overseas_page',preloadedMarker:false},{...check('ENCAR_STATE_MISSING','43123457'),stateShape:'overseas_page',preloadedMarker:false}],{code:'ENCAR_AMBIGUOUS'}),
  checked([{...check('ENCAR_UNAVAILABLE'),stateShape:'missing',preloadedMarker:false,upstreamStatus:undefined}]),
  checked([check('FOUND'),check('ENCAR_ACCESS_BLOCKED','43123457')],{code:'ENCAR_ACCESS_BLOCKED'}),
  checked([check('ENCAR_STATE_MISSING')],{counts:{searchRequests:1,searchResults:3,candidateIds:3,nativeRequests:3,verifiedIds:0}}),
  checked([],{code:'SEARCH_NO_CANDIDATE',stage:'search',counts:{searchRequests:2,searchResults:0,candidateIds:0,nativeRequests:0,verifiedIds:0}})
 ];
 for(const expected of cases){
  const s=fixture(t,{probe:()=>({...expected,checks:expected.checks.map(value=>({...value,actualPlate:PLATE,vin:'PRIVATE_VIN',url:'https://private.invalid',rawText:'PRIVATE_BODY',token:TOKEN}))})}),r=await run(createEncarIdHandler({probe:s.probe}),request({plate:PLATE,diagnostic:'simple'}));
  assert.equal(r.status,200);assert.equal(r.body.status,'diagnostic');assert.deepEqual(r.body.report,JSON.parse(JSON.stringify(expected)));assert(!JSON.stringify(r.body).includes('PRIVATE'));assert(!JSON.stringify(r.body).includes(PLATE));assert(!JSON.stringify(r.body).includes(TOKEN));assert.deepEqual(s.providers,[]);
 }
});

test('invalid or inconsistent completed-check evidence cannot enter a diagnostic report',async t=>{
 const check={id:'43123456',code:'ENCAR_STATE_MISSING',upstreamStatus:200,stateShape:'missing',preloadedMarker:false,nextDataMarker:false};
 const base={code:'ENCAR_ID_UNVERIFIED',stage:'verification',counts:{searchRequests:1,searchResults:1,candidateIds:1,nativeRequests:1,verifiedIds:0},checks:[check]};
 const invalid=[
  {...base,checks:null},{...base,checks:{}},{...base,checks:[null]},
  ...[{id:43123456},{id:'00000000'},{code:'PRIVATE_REASON'},{stateShape:'PRIVATE_STATE'},{preloadedMarker:'false'},{nextDataMarker:0},{stateShape:'preloaded'},{stateShape:'next_data'},...[0,600,200.5,'200',null].map(upstreamStatus=>({upstreamStatus}))].map(value=>({...base,checks:[{...check,...value}]})),
  {...base,checks:Array.from({length:7},(_,i)=>({...check,id:String(43123456+i)}))},
  {...base,checks:[check,{...check,id:'43123457'}]},
  {...base,counts:{...base.counts,candidateIds:2,nativeRequests:2},checks:[check,check]},
  {...base,checks:[{...check,code:'FOUND',stateShape:'preloaded',preloadedMarker:true}]},
  {...report(),checks:[{...check,id:'43123457',code:'FOUND',stateShape:'preloaded',preloadedMarker:true}]},
  {...report(),checks:[check]},
  {...report(),checks:[{...check,code:'FOUND',stateShape:'next_data',nextDataMarker:true}]},
  {...report(),checks:[{...check,code:'FOUND',stateShape:'preloaded',preloadedMarker:true}]},
  {...base,checks:[{...check,stateShape:'official_json',preloadedMarker:true}]},
  {...base,checks:[{...check,stateShape:'official_json',nextDataMarker:true}]},
  {...base,checks:[{...check,stateShape:'official_page',preloadedMarker:true}]},
  {...base,checks:[{...check,stateShape:'official_page',nextDataMarker:true}]},
  {...base,checks:[{...check,stateShape:'overseas_page',preloadedMarker:true}]},
  {...base,checks:[{...check,stateShape:'overseas_page',nextDataMarker:true}]}
 ];
 for(const value of invalid){
  const s=fixture(t,{probe:()=>value}),r=await run(createEncarIdHandler({probe:s.probe}),request({plate:PLATE,diagnostic:'simple'}));assert.equal(r.status,200);assert.equal(r.body.report.code,'REPORT_UNAVAILABLE');assert(!('checks'in r.body.report));assert(!('id'in r.body.report));assert(!JSON.stringify(r.body).includes('PRIVATE'));assert.deepEqual(s.providers,[]);
 }
});

test('normal and diagnostic lookups for one plate cannot share an in-flight result',async t=>{
 const s=fixture(t);let releaseLookup,releaseProbe,lookups=0,probes=0;const held=[];
 const lookupWait=new Promise(resolve=>releaseLookup=resolve),probeWait=new Promise(resolve=>releaseProbe=resolve),handler=createEncarIdHandler({lookup:async()=>{lookups++;return lookupWait;},probe:async()=>{probes++;return probeWait;}});
 const context=body=>({request:request(body),env:ENV,waitUntil(promise){held.push(promise);}}),normal=handler(context({plate:PLATE})),diagnostic=handler(context({plate:PLATE,diagnostic:'simple'}));
 while(lookups+probes<2)await new Promise(resolve=>setImmediate(resolve));assert.equal(s.calls.length,4);assert.equal(lookups,1);assert.equal(probes,1);
 releaseLookup({status:'found',plate:PLATE,id:'43123456',provider:'overseas',sourceUrl:source()});releaseProbe(report());
 const [a,b]=await Promise.all([normal,diagnostic]),[aBody,bBody]=await Promise.all([a.json(),b.json()]);assert.equal(aBody.status,'found');assert.equal(bBody.status,'diagnostic');assert(!('report'in aBody));assert(!('plate'in bBody));await Promise.all(held);
});

test('diagnostic usage is recorded as a provider check without a saved advertisement ID',async t=>{
 for(const code of ['FOUND','SEARCH_NO_CANDIDATE']){
  const s=fixture(t,{telemetry:true,probe:()=>code==='FOUND'?report():{code,stage:'verification',counts:{searchRequests:1,searchResults:0,candidateIds:0,nativeRequests:0,verifiedIds:0}}}),held=[],handler=createEncarIdHandler({probe:s.probe});
  const response=await handler({request:request({plate:PLATE,diagnostic:'simple'}),env:{...ENV,SUPABASE_SERVICE_ROLE_KEY:'synthetic-service-key'},waitUntil(promise){held.push(promise);}});assert.equal(response.status,200);assert.equal((await response.json()).status,'diagnostic');await Promise.all(held);
  assert.equal(s.events.length,1);const event=s.events[0];assert.equal(event.stage,'provider');assert.equal(event.ok,code==='FOUND');assert.equal(event.adId,null);assert.equal(event.httpStatus,200);assert(!JSON.stringify(event).includes(PLATE));assert(!JSON.stringify(event).includes(TOKEN));assert.deepEqual(s.providers,[]);
 }
});

test('a cancelled diagnostic settles immediately and ignores a late report before a fresh check',async t=>{
 let release,invocations=0;const pending=new Promise(resolve=>release=resolve),controller=new AbortController(),s=fixture(t,{probe:()=>++invocations===1?pending:report()}),handler=createEncarIdHandler({probe:s.probe}),old=run(handler,request({plate:PLATE,diagnostic:'simple'},{signal:controller.signal}));
 while(!s.probes.length)await new Promise(resolve=>setImmediate(resolve));controller.abort();const cancelled=await old;assert.equal(cancelled.status,408);assert.equal(cancelled.body.code,'REQUEST_ABORTED');assert(!('report'in cancelled.body));assert.equal(s.probes[0].signal.aborted,true);
 const fresh=await run(handler,request({plate:PLATE,diagnostic:'simple'}));assert.equal(fresh.status,200);assert.deepEqual(fresh.body.report,report());release({...report(),id:'43999999'});await new Promise(resolve=>setImmediate(resolve));assert.equal(fresh.body.report.id,'43123456');assert.equal(invocations,2);assert.deepEqual(s.providers,[]);
});

test('the 45-second diagnostic deadline cannot return an authenticated report from a late provider',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});let release;const pending=new Promise(resolve=>release=resolve),s=fixture(t,{probe:()=>pending}),handler=createEncarIdHandler({probe:s.probe}),waiting=run(handler,request({plate:PLATE,diagnostic:'simple'}));
 while(!s.probes.length)await new Promise(resolve=>setImmediate(resolve));t.mock.timers.tick(45000);const r=await waiting;assert.equal(r.status,504);assert.equal(r.body.code,'REQUEST_TIMEOUT');assert(!('report'in r.body));assert.equal(s.probes[0].signal.aborted,true);release(report());await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(s.providers,[]);
});

test('optional VIN is normalized and passed only to the authorized provider mode without leaking into responses',async t=>{
 const vin='KMHXX00XXPU000001',fullwidth=value=>value.replace(/[!-~]/gu,char=>String.fromCodePoint(char.codePointAt(0)+0xfee0));
 for(const diagnostic of[false,true]){
  const s=fixture(t,{vin,probe:()=>({...report(),vin,privateBody:'PRIVATE_VIN_BODY'})}),r=await run(createEncarIdHandler({lookup:s.lookup,probe:s.probe}),request({plate:PLATE,vin:' '+fullwidth(vin.toLowerCase())+' ',...(diagnostic?{diagnostic:'simple'}:{})}));
  assert.equal(r.status,200);assert.equal(s.calls.length,2);assert.equal(diagnostic?s.probes[0].vin:s.providers.length,diagnostic?vin:1);
  const text=JSON.stringify(r.body);assert(!text.includes(vin));assert(!text.includes('PRIVATE'));assert(!('vin'in r.body));if(diagnostic)assert(!('vin'in r.body.report));
 }
});

test('invalid optional VIN types, length and excluded characters are rejected before any auth or provider request',async t=>{
 const s=fixture(t),handler=createEncarIdHandler({lookup:s.lookup,probe:s.probe});
 for(const vin of[null,'',false,123,[],{},'KMHXX00XXPU00000','KMHXX00XXPU0000012','IMHXX00XXPU000001','OMHXX00XXPU000001','QMHXX00XXPU000001','KMHXX00X XPU000001','KMHXX00XXPU00000\u0000'])for(const diagnostic of[false,true]){
  const r=await run(handler,request({plate:PLATE,vin,...(diagnostic?{diagnostic:'simple'}:{})}));assert.equal(r.status,400,JSON.stringify({vin,diagnostic}));assert.equal(r.body.code,'INVALID_REQUEST');
 }
 for(const extra of[{VIN:'KMHXX00XXPU000001'},{vehicleVin:'KMHXX00XXPU000001'},{vin:'KMHXX00XXPU000001',candidateId:'43123456'}])assert.equal((await run(handler,request({plate:PLATE,...extra}))).status,400);
 noTraffic(s);
});

test('normalization coalesces the same VIN while different VIN, absent VIN, provider credentials and diagnostic mode stay isolated',async t=>{
 const s=fixture(t),seen=[],held=[],controllers=[];const lookup=options=>new Promise(resolve=>{seen.push({kind:'lookup',options});held.push(()=>resolve({status:'found',plate:PLATE,id:'43123456',provider:'overseas',sourceUrl:source()}));}),probe=options=>new Promise(resolve=>{seen.push({kind:'probe',options});held.push(()=>resolve(report()));}),handler=createEncarIdHandler({lookup,probe});
 const call=(body,env=ENV,signal)=>run(handler,request(body,{signal}),env),vin='KMHXX00XXPU000001',vin2='KMHXX00XXPU000002';
 // A fixed number of setImmediate turns can elapse before the asynchronous
 // provider key is ready on a busy runner. Keep each exact barrier time-bounded.
 async function waitForVinStep(check){
  const deadline=performance.now()+2000;
  while(!check()){
   if(performance.now()>=deadline)assert.fail('VIN fixture barrier: '+s.calls.length+' auth calls, '+seen.length+' provider calls');
   await new Promise(resolve=>setTimeout(resolve,2));
  }
 }
 t.after(()=>held.forEach(release=>release()));
 controllers.push(new AbortController());const first=call({plate:PLATE,vin},ENV,controllers[0].signal);await waitForVinStep(()=>seen.length===1);
 const same=call({plate:' １２가-３４５６ ',vin:vin.toLowerCase()});await waitForVinStep(()=>s.calls.length===4);await new Promise(resolve=>setImmediate(resolve));assert.equal(seen.length,1);
 const otherVin=call({plate:PLATE,vin:vin2});await waitForVinStep(()=>seen.length===2);
 const absent=call({plate:PLATE});await waitForVinStep(()=>seen.length===3);
 const credential=call({plate:PLATE,vin},{...ENV,TAVILY_API_KEY:'other-synthetic-key'});await waitForVinStep(()=>seen.length===4);
 const diagnostic=call({plate:PLATE,vin,diagnostic:'simple'});await waitForVinStep(()=>seen.length===5);
 assert.equal(s.calls.length,12,'Every joining request still authenticates independently');assert.deepEqual(seen.map(row=>[row.kind,row.options.vin||null]),[['lookup',vin],['lookup',vin2],['lookup',null],['lookup',vin],['probe',vin]]);
 controllers[0].abort();const cancelled=await first;assert.equal(cancelled.status,408);assert.equal(seen[0].options.signal.aborted,false,'The second normalized-VIN consumer keeps the shared operation alive');
 held.forEach(release=>release());const responses=await Promise.all([same,otherVin,absent,credential,diagnostic]);assert(responses.every(row=>row.status===200));assert(responses.every(row=>!JSON.stringify(row.body).includes(vin)));assert.equal(responses.at(-1).body.status,'diagnostic');
 const fresh=call({plate:PLATE,vin});await waitForVinStep(()=>seen.length===6);held.at(-1)();assert.equal((await fresh).status,200);assert.equal(s.calls.length,14,'Completed VIN lookups are not a credential or result cache');
});

test('a valid optional VIN reaches only the bounded global fallback after the seven initial publisher searches',async t=>{
 const vin='KMHXX00XXPU000001',s=fixture(t,{foreignFlow:true,vin,searchResponse:(host,body)=>json({results:!host&&body.query==='"'+vin+'" Encar'?[{url:source(),raw_content:raw()}]:[]})});
 const r=await run(onRequest,request({plate:PLATE,vin:vin.toLowerCase()}),{...ENV,TAVILY_API_KEY:'synthetic-search-secret'});
 assert.equal(r.status,200);assert.equal(r.body.id,'43123456');assert.equal(s.searches.length,9);assert.equal(s.searches.filter(body=>body.include_domains.length===1).length,7);
 assert.deepEqual(s.searches.slice(7).map(body=>body.query),['"'+PLATE+'" Encar','"'+vin+'" Encar']);assert(s.searches.slice(0,7).every(body=>!body.query.includes(vin)));assert.equal(s.extracts.length,0);assert(!JSON.stringify(r.body).includes(vin));
});

test('all configured publishers and official-page evidence fit both diagnostic budgets with optional observations trimmed last',async t=>{
 assert.deepEqual(OVERSEAS_LOOKUP_LIMITS,{searchRequests:9,searchResults:27,pages:27,observations:32,sourceResults:9,foreignExtracts:5,nativeCandidates:3});
 assert(OVERSEAS_PUBLISHERS.length>=13);const ids=OVERSEAS_PUBLISHERS.map(row=>row.id),sources=ids.map((source,index)=>sourceRow(source,index<13?{pages:index===0?3:2,rawPages:index===0?3:2}:{})),searches=ids.slice(0,13).map((source,index)=>searchOutcome({source,results:index<7?3:1}));
 const observations=Array.from({length:32},(_,index)=>observation({source:ids[index%ids.length],pageIndex:index%27,phase:index<27?'search':'extract',rawPlate:'multiple',indexedPlate:'multiple',origin:'conflicting',reason:'indexed_field_unmatched',urlId:'999999999999'}));
 const links=Array.from({length:3},(_,index)=>{const prefix='https://senatcars.ru/search?q=',suffix='&page='+index;return{source:'senat',url:prefix+'x'.repeat(2048-prefix.length-suffix.length)+suffix};});
 for(const found of[false,true]){
  const check={id:'43123456',code:found?'FOUND':'ENCAR_STATE_MISSING',stateShape:'official_page',preloadedMarker:false,nextDataMarker:false};
  const input={code:found?'FOUND':'ENCAR_ID_UNVERIFIED',stage:found?'complete':'verification',counts:{searchRequests:9,searchResults:27,candidateIds:1,nativeRequests:1,verifiedIds:found?1:0},checks:[check],sources,searches,observations,sourceLinks:links,...(found?{id:check.id}:{})};
  const snapshot=JSON.stringify(input);assert(new TextEncoder().encode(snapshot).byteLength>15000);
  for(const diagnostic of found?[true]:[true,false]){
   const s=fixture(t,{probe:()=>input,lookup:()=>{throw Object.assign(Error('PRIVATE_VIN_BODY'),{code:input.code,report:input});}}),r=await run(createEncarIdHandler({lookup:s.lookup,probe:s.probe}),request({plate:PLATE,...(diagnostic?{diagnostic:'simple'}:{})}));assert.equal(r.status,diagnostic?200:422);assert.equal(r.body.report.code,input.code);assert.deepEqual(r.body.report.sources,sources);assert.deepEqual(r.body.report.searches,searches);assert.deepEqual(r.body.report.checks,[check]);assert.deepEqual(r.body.report.sourceLinks,links);assert.deepEqual(r.body.report.counts,input.counts);assert(r.body.report.observations.length<32);assert.deepEqual(r.body.report.observations,observations.slice(0,r.body.report.observations.length));assert(new TextEncoder().encode(JSON.stringify(r.body.report)).byteLength<=15000);assert(new TextEncoder().encode(JSON.stringify(r.body)).byteLength<=16384);assert(!JSON.stringify(r.body).includes('PRIVATE'));assert(!JSON.stringify(r.body).includes(PLATE));
  }
  assert.equal(JSON.stringify(input),snapshot,'Sanitizing/trimming never mutates the provider result');
 }
});
