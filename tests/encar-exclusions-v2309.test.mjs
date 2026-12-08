import test from 'node:test';
import assert from 'node:assert/strict';
import { probeOverseasEncarLookup, findOverseasEncarAdvertisement, MAX_EXCLUDED_IDS, OVERSEAS_LOOKUP_LIMITS } from '../functions/_shared/encar-id-overseas.mjs';

// Generated identities and bounded in-memory transport only. No real vehicle,
// account, file, provider key or paid search is contacted by these checks.
const PLATE='12가3456',A='52000001',B='52000002',C='52000003',D='52000004',KEY='synthetic-exclusion-key';
const SEARCH='https://api.tavily.com/search',EXTRACT='https://api.tavily.com/extract';
const native=id=>'https://fem.encar.com/cars/detail/'+id;
const official=(id,plate=PLATE)=>'# Encar\n\n등록번호 '+id+'\n\n차량번호 '+plate;
const photo=(id,view)=>'https://ci.encar.com/carpicture05/pic'+id.slice(0,4)+'/'+id+'_'+view+'.jpg';
const primary=(id,extra={})=>({url:'https://encar.spb.ru/auto/'+id+'/',content:PLATE,raw_content:'# Synthetic\n\nLicense plate: '+PLATE+'\n\n[Original Encar]('+native(id)+')',...extra});
const gallery=(id,extra={})=>({url:'https://tlv-auto-korea.kg/catalog/'+id,content:PLATE,raw_content:'# Synthetic\n\n'+PLATE,images:[photo(id,'001'),photo(id,'002')],...extra});
function fixture({initial={},fallback=[],foreign={},officials={}}={}){
 const calls=[],searches=[],nativeExtracts=[],foreignExtracts=[];
 const fetchImpl=async(url,options)=>{
  assert([SEARCH,EXTRACT].includes(url));assert.equal(options.headers.Authorization,'Bearer '+KEY);assert.equal(options.redirect,'manual');
  const body=JSON.parse(options.body);calls.push({url,body});
  if(url===SEARCH){searches.push(body);assert(searches.length<=9);const results=body.include_domains.length===1?(initial[body.include_domains[0]]||[]):typeof fallback==='function'?fallback(body):fallback;assert(results.length<=3);return Response.json({results});}
  if(body.include_images===false){nativeExtracts.push(body);assert(body.urls.length<=3);return Response.json({results:body.urls.flatMap(url=>{const id=url.split('/').at(-1);return typeof officials[id]==='string'?[{url,raw_content:officials[id]}]:[];})});}
  foreignExtracts.push(body);assert(body.urls.length<=5);return Response.json({results:body.urls.flatMap(url=>foreign[url]?[{url,...foreign[url]}]:[])});
 };
 return{calls,searches,nativeExtracts,foreignExtracts,run:(options={})=>probeOverseasEncarLookup({plate:PLATE,env:{TAVILY_API_KEY:KEY},fetchImpl,...options}),find:(options={})=>findOverseasEncarAdvertisement({plate:PLATE,env:{TAVILY_API_KEY:KEY},fetchImpl,...options})};
}
function selectable(report){return[report.id,...(report.candidates||[]).map(row=>row.id),...(report.checks||[]).map(row=>row.id)].filter(Boolean);}
function absent(report,ids){for(const id of ids){assert(!selectable(report).includes(id),id);assert(!(report.observations||[]).some(row=>row.urlId===id),id);}}

test('known rejected strong matches do not suppress bounded fallback to another advertisement',async()=>{
 const f=fixture({initial:{'encar.spb.ru':[primary(A)]},fallback:[gallery(B)],officials:{[B]:official(B)}}),r=await f.run({excludeIds:[A]});
 assert.equal(r.code,'FOUND');assert.equal(r.id,B);assert.equal(f.searches.length,9);absent(r,[A]);assert(!f.foreignExtracts.some(body=>body.urls.includes(primary(A).url)));assert.deepEqual(f.nativeExtracts.flatMap(body=>body.urls),[native(B)]);
});
test('all rejected source and gallery IDs leave no selectable candidate and no native/body requests for them',async()=>{
 const f=fixture({initial:{'encar.spb.ru':[primary(A)],'tlv-auto-korea.kg':[gallery(B)]},fallback:[primary(A),gallery(B)]}),r=await f.run({excludeIds:[A,B]});
 assert.equal(r.code,'SEARCH_NO_CANDIDATE');assert.equal(r.counts.candidateIds,0);assert.equal(f.searches.length,9);assert.equal(f.nativeExtracts.length,0);assert.equal(f.foreignExtracts.length,0);absent(r,[A,B]);
});
test('excluded IDs are removed before the three-official-candidate selection budget',async()=>{
 const excluded=[A,B,C],f=fixture({initial:{'tlv-auto-korea.kg':[gallery(A),gallery(B),gallery(C)]},fallback:[gallery(D)],officials:{[D]:official(D)}}),r=await f.run({excludeIds:excluded});
 assert.equal(r.code,'FOUND');assert.equal(r.id,D);assert.deepEqual(f.nativeExtracts.flatMap(body=>body.urls),[native(D)]);absent(r,excluded);
});
test('an alias resolving to an excluded canonical ID is hidden and cannot be rechecked or suppress fallback',async()=>{
 const f=fixture({initial:{'tlv-auto-korea.kg':[gallery(B)]},fallback:[gallery(D)],officials:{[B]:official(A),[A]:official(A),[D]:official(D)}}),r=await f.run({excludeIds:[A]});
 assert.equal(r.code,'FOUND');assert.equal(r.id,D);assert.deepEqual(f.nativeExtracts.flatMap(body=>body.urls),[native(B),native(D)]);assert.equal(r.counts.nativeRequests,2);absent(r,[A,B]);
});
test('several aliases of one rejected canonical ID do not duplicate its native recheck or block a fresh candidate',async()=>{
 const f=fixture({initial:{'tlv-auto-korea.kg':[gallery(B),gallery(C)]},fallback:[gallery(D)],officials:{[B]:official(A),[C]:official(A),[A]:official(A),[D]:official(D)}}),r=await f.run({excludeIds:[A]});
 assert.equal(r.code,'FOUND');assert.equal(r.id,D);assert.deepEqual(f.nativeExtracts.flatMap(body=>body.urls),[native(B),native(C),native(D)]);assert.equal(f.nativeExtracts.length,2);absent(r,[A,B,C]);
});
test('a rejected canonical discovered from a trusted foreign alias never uses the foreign fast path',async()=>{
 const f=fixture({initial:{'encar.spb.ru':[primary(B)]},fallback:[gallery(D)],officials:{[B]:official(A),[D]:official(D)}}),r=await f.run({excludeIds:[A]});
 assert.equal(r.code,'FOUND');assert.equal(r.id,D);assert(f.nativeExtracts.length>=2);absent(r,[A,B]);
});
test('canonical recheck propagates rejection to all known aliases and continues to a different candidate',async()=>{
 const f=fixture({initial:{'tlv-auto-korea.kg':[gallery(B)]},fallback:[gallery(D)],officials:{[B]:official(C),[C]:official(A),[A]:official(A),[D]:official(D)}}),r=await f.run({excludeIds:[A]});
 assert.equal(r.code,'FOUND');assert.equal(r.id,D);assert.deepEqual(f.nativeExtracts.flatMap(body=>body.urls),[native(B),native(C),native(D)]);assert.equal(r.counts.nativeRequests,3);absent(r,[A,B,C]);
});
test('later fallback candidates can still confirm a new canonical ID within both three-ID budgets',async()=>{
 const f=fixture({initial:{'tlv-auto-korea.kg':[gallery(B)]},fallback:[gallery(D)],officials:{[B]:official(A),[D]:official(C),[C]:official(C)}}),r=await f.run({excludeIds:[A]});
 assert.equal(r.code,'FOUND');assert.equal(r.id,C);assert.deepEqual(f.nativeExtracts.flatMap(body=>body.urls),[native(B),native(D),native(C)]);assert.equal(r.counts.nativeRequests,3);assert(r.counts.candidateIds>=r.counts.nativeRequests);absent(r,[A,B]);
});
test('canonical confirmation remains mandatory and rejects a wrong full plate with exclusions present',async()=>{
 const f=fixture({initial:{'encar.spb.ru':[primary(B)]},officials:{[B]:official(B,'34나5678')}}),r=await f.run({excludeIds:[A]});
 assert.notEqual(r.code,'FOUND');assert.equal(r.counts.verifiedIds,0);assert(r.checks.some(row=>row.code==='ENCAR_PLATE_MISMATCH'));absent(r,[A]);
});
test('Extract-discovered excluded identity enables the remaining bounded discovery phase',async()=>{
 const url='https://encar.spb.ru/auto/'+B+'/',unknown={url,content:PLATE,raw_content:'# Synthetic vehicle\n\n'+PLATE};
 const f=fixture({initial:{'encar.spb.ru':[unknown]},foreign:{[url]:{raw_content:primary(A).raw_content}},fallback:[gallery(D)],officials:{[D]:official(D)}}),r=await f.run({excludeIds:[A]});
 assert.equal(r.code,'FOUND');assert.equal(r.id,D);assert.equal(f.searches.length,9);assert.equal(f.foreignExtracts.length,1);absent(r,[A]);
});
test('paired Senat records of a rejected advertisement never become original links or proof',async()=>{
 const docs=['passport','certificate'].map(type=>({url:'https://senatcars.ru/korean/documentation/'+type+'/synthetic-'+A,content:PLATE,raw_content:'# Synthetic\n\nНомер регистрации: '+PLATE}));
 const f=fixture({initial:{'senatcars.ru':docs}}),r=await f.run({excludeIds:[A]});assert.notEqual(r.code,'FOUND');assert.equal(f.foreignExtracts.length,0);assert.deepEqual(r.sourceLinks||[],[]);absent(r,[A]);
});
test('arbitrary and encoded Senat originals of a rejected canonical alias are removed before the original-link budget',async()=>{
 const car={...primary(B),url:'https://senatcars.ru/korean/car/synthetic-'+B},alias={url:'https://senatcars.ru/vehicles/synthetic?item='+B,content:PLATE},encoded={url:'https://senatcars.ru/vehicles/other?opaque=%FF&item='+[...B].map(digit=>'%'+digit.charCodeAt(0).toString(16)).join(''),content:PLATE},next='https://senatcars.ru/vehicles/fresh?item='+D;
 const f=fixture({initial:{'senatcars.ru':[car,alias,encoded]},fallback:[gallery(D),{url:next,content:PLATE}],officials:{[B]:official(A),[D]:official(D)}}),r=await f.run({excludeIds:[A]});
 assert.equal(r.code,'FOUND');assert.equal(r.id,D);assert.deepEqual(r.sourceLinks,[{source:'senat',url:next}]);absent(r,[A,B]);
 const rejected=['https://senatcars.ru/vehicles/one?item='+A,'https://senatcars.ru/vehicles/two?item='+A,'https://senatcars.ru/vehicles/three?item='+A];
 const before=fixture({initial:{'senatcars.ru':rejected.map(url=>({url,content:PLATE}))},fallback:[gallery(D),{url:next,content:PLATE}],officials:{[D]:official(D)}}),clean=await before.run({excludeIds:[A]});assert.equal(clean.id,D);assert.deepEqual(clean.sourceLinks,[{source:'senat',url:next}]);
});
test('empty exclusions preserve existing fast proofs and caller arrays cannot mutate captured exclusions',async()=>{
 const list=[A],f=fixture({initial:{'encar.spb.ru':[primary(A)]},fallback:[gallery(B)],officials:{[B]:official(B)}}),task=f.run({excludeIds:list});list.length=0;
 const r=await task;assert.equal(r.id,B);absent(r,[A]);
 const legacy=fixture({initial:{'encar.spb.ru':[primary(A)]}}),old=await legacy.run({excludeIds:[]});assert.equal(old.id,A);assert.equal(legacy.nativeExtracts.length,0);
});
test('all hundred valid exclusions remain bounded; malformed direct provider inputs make no paid request',async()=>{
 const ids=Array.from({length:MAX_EXCLUDED_IDS},(_,i)=>String(53000000+i)),f=fixture();await f.run({excludeIds:ids});assert(f.searches.length<=OVERSEAS_LOOKUP_LIMITS.searchRequests);
 for(const excludeIds of [null,{},'52000001',[A,A],[Number(A)],['12345'],[' '+A],Array.from({length:101},(_,i)=>String(54000000+i))]){
  const bad=fixture();await assert.rejects(bad.find({excludeIds}),error=>error.code==='INVALID_REQUEST');assert.equal(bad.calls.length,0);
 }
});
test('an already-aborted exclusion lookup emits no paid request or rejected identity',async()=>{
 const controller=new AbortController();controller.abort();const f=fixture({initial:{'encar.spb.ru':[primary(A)]}}),options={excludeIds:[A],signal:controller.signal},r=await f.run(options);
 assert.equal(r.code,'REQUEST_ABORTED');assert(!JSON.stringify(r).includes(A));await assert.rejects(f.find(options),error=>error.code==='REQUEST_ABORTED'&&error.name==='AbortError');assert.equal(f.calls.length,0);
});
