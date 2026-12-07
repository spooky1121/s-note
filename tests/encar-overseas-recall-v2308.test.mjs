import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { probeOverseasEncarLookup, readOfficialEncarIdentity, validatedOverseasSourceUrl, OVERSEAS_PUBLISHERS, OVERSEAS_LOOKUP_LIMITS } from '../functions/_shared/encar-id-overseas.mjs';
// Generated plate/ID fixtures only; no live requests, real inventory mappings or keys.
const SEARCH='https://api.tavily.com/search',EXTRACT='https://api.tavily.com/extract',KEY='synthetic-recall-key';
const PLATE='28오6877',OTHER='12가3456',native=id=>'https://fem.encar.com/cars/detail/'+id;
const picture=(id,view='002')=>'https://ci.encar.com/carpicture05/pic'+id.slice(0,4)+'/'+id+'_'+view+'.jpg';
const official=(id,plate=PLATE)=>'# 엔카\n\n* 등록번호 '+id+'\n\n### 합성 차량 모델\n\n**차량번호**: '+plate;
const row=(url,raw_content=null,extra={})=>({url,title:'Synthetic vehicle',content:'Synthetic source',raw_content,...extra});
const vostok=(id,plate=PLATE,alternate=String(Number(id)+1))=>'# Synthetic vehicle\n\n[Another listing of this VIN]('+native(alternate)+')\n\nГосномер (Корея)**'+plate+'**\n\nОбъявление на encar**[№ '+id+' ↗]('+native(id)+')**\n\n## Предложения партнёров\n\nFooter example '+OTHER+'\n\n[Other listing]('+native(alternate)+')';
function fixture({initial={},fallback=[],foreign={},officials={},nativeReply,foreignReply}={}){
 const calls=[],searches=[],extracts=[],nativeExtracts=[];let fallbackCount=0;
 const fetchImpl=async(url,options)=>{
  assert([SEARCH,EXTRACT].includes(url),'Only bounded Tavily endpoints are contacted');assert.equal(options.method,'POST');assert.equal(options.redirect,'manual');assert.equal(options.headers.Authorization,'Bearer '+KEY);
  const body=JSON.parse(options.body);calls.push({url,body});
  if(url===SEARCH){searches.push(body);assert.equal(body.max_results,3);assert.equal(body.chunks_per_source,3);assert.equal(body.exact_match,true);assert.equal(body.include_domains_mode,'restrict');assert(searches.length<=OVERSEAS_LOOKUP_LIMITS.searchRequests);
   if(body.include_domains.length===1){const value=initial[body.include_domains[0]]??[];return value instanceof Response?value:Response.json({results:value});}
   const value=typeof fallback==='function'?fallback(body,fallbackCount++):fallback;return Response.json({results:value});
  }
  if(body.include_images===false){nativeExtracts.push(body);assert(body.urls.length<=3);assert(nativeExtracts.length<=2);assert(body.urls.every(url=>/^https:\/\/fem\.encar\.com\/cars\/detail\/[1-9][0-9]{5,11}$/u.test(url)));
   if(nativeReply)return nativeReply(body,nativeExtracts.length);
   return Response.json({results:body.urls.flatMap(url=>{const id=url.split('/').at(-1),raw_content=officials[id];return typeof raw_content==='string'?[{url,raw_content}]:[];})});
  }
  extracts.push(body);assert(extracts.length<=1);assert(body.urls.length<=5);assert(body.urls.every(url=>validatedOverseasSourceUrl(url)===url));
  if(foreignReply)return foreignReply(body);
  return Response.json({results:body.urls.flatMap(url=>foreign[url]?[{url,...foreign[url]}]:[])});
 };
 return{calls,searches,extracts,nativeExtracts,run:(extra={})=>probeOverseasEncarLookup({plate:PLATE,env:{TAVILY_API_KEY:KEY},fetchImpl,...extra})};
}

test('request contract uses supported chunk bounds and preserves a direct old-publisher primary proof',async()=>{
 const id='51000001',url='https://encar.spb.ru/auto/'+id+'/';const f=fixture({initial:{'encar.spb.ru':[row(url,'# Synthetic\n'+PLATE+'\n[Original]('+native(id)+')')]}}),r=await f.run();assert.equal(r.code,'FOUND');assert.equal(r.id,id);assert.equal(f.searches.length,7);assert.equal(f.nativeExtracts.length,0);assert.equal(OVERSEAS_PUBLISHERS.length,15);
});
test('Vostok uses its current labelled ad rather than the route, VIN sibling banner, table or footer',async()=>{
 const id='51000011',other='51000012',route='51000019',url='https://vostokdrive.by/catalog/korea/car/'+route;
 const f=fixture({initial:{'vostokdrive.by':[row(url,vostok(id,PLATE,other))]},officials:{[id]:official(id)}}),r=await f.run();assert.equal(r.code,'FOUND');assert.equal(r.id,id);assert.deepEqual(f.nativeExtracts.flatMap(x=>x.urls),[native(id)]);assert.equal(r.sources.find(s=>s.source==='vostok').plateMatchedPages,0,'Official confirmation does not falsely claim foreign primary verification');
});
test('Vostok primary mismatch cannot be rescued by requested plate in partner/footer text',async()=>{
 const id='51000021',f=fixture({initial:{'vostokdrive.by':[row('https://vostokdrive.by/car/'+id,vostok(id,OTHER)+'\n'+PLATE)]},officials:{[id]:official(id)}}),r=await f.run();assert.notEqual(r.code,'FOUND');assert.equal(f.nativeExtracts.length,0);assert.equal(r.counts.verifiedIds,0);
});
test('a plate-less TLV gallery is confirmed by both official primary fields',async()=>{
 const id='51000031',f=fixture({initial:{'tlv-auto-korea.kg':[row('https://tlv-auto-korea.kg/catalog/'+id,'# Synthetic\nEncar source',{images:[picture(id),picture(id,'003')]})]},officials:{[id]:official(id)}}),r=await f.run();assert.equal(r.code,'FOUND');assert.equal(r.id,id);assert.equal(r.checks[0].stateShape,'official_page');assert.equal(r.checks[0].code,'FOUND');
});
test('official aliases require a second exact canonical registration and plate confirmation',async()=>{
 const alias='51000041',canonical='51000042',url='https://vostokdrive.by/car/'+alias;
 const f=fixture({initial:{'vostokdrive.by':[row(url,vostok(alias))]},officials:{[alias]:official(canonical),[canonical]:official(canonical)}}),r=await f.run();assert.equal(r.code,'FOUND');assert.equal(r.id,canonical);assert.deepEqual(f.nativeExtracts.flatMap(x=>x.urls),[native(alias),native(canonical)]);assert(r.checks.some(c=>c.id===alias&&c.code==='ENCAR_ID_MISMATCH'));assert(r.checks.some(c=>c.id===canonical&&c.code==='FOUND'));
 const missing=fixture({initial:{'vostokdrive.by':[row(url,vostok(alias))]},officials:{[alias]:official(canonical)}}),m=await missing.run();assert.notEqual(m.code,'FOUND');assert.equal(m.counts.verifiedIds,0);assert(!m.checks.some(c=>c.code==='FOUND'));
});
test('official wrong, footer-only, hidden, missing and conflicting identity fields never verify',async()=>{
 const id='51000051',url=native(id),invalid=[official(id,OTHER),official(id,OTHER)+'\n## 추천 차량\n**차량번호**: '+PLATE,'# Vehicle\n등록번호 '+id+'\nFooter example '+PLATE,'<main>등록번호 '+id+' 차량번호 '+PLATE+'</main>',JSON.stringify({registration:id,plate:PLATE}),official(id)+'\n등록번호 51000052',official(id)+'\n차량번호 '+OTHER];
 for(const raw_content of invalid){assert.notEqual(readOfficialEncarIdentity({url,raw_content},id,PLATE).code,'FOUND');const f=fixture({initial:{'tlv-auto-korea.kg':[row('https://tlv-auto-korea.kg/catalog/'+id,null,{images:[picture(id),picture(id,'003')]})]},officials:{[id]:raw_content}});assert.notEqual((await f.run()).code,'FOUND');}
 assert.equal(readOfficialEncarIdentity({url,raw_content:official(id)},id,PLATE).code,'FOUND');
});
test('unrequested official URLs, duplicate bodies and malformed extraction schemas fail closed',async()=>{
 const ids=['51000061','51000062','51000063'],records=ids.map(id=>row('https://tlv-auto-korea.kg/catalog/'+id,null,{images:[picture(id),picture(id,'003')]}));
 for(const result of [{results:[{url:'https://evil.invalid/cars/detail/'+ids[0],raw_content:official(ids[0])}]},{results:[{url:native(ids[0]),raw_content:official(ids[0])},{url:native(ids[0]),raw_content:official(ids[0],OTHER)}]},{results:[{url:native(ids[0]),raw_content:official(ids[0])}],failed_results:{}}]){const f=fixture({initial:{'tlv-auto-korea.kg':records},nativeReply:()=>Response.json(result)});assert.notEqual((await f.run()).code,'FOUND');}
});
test('two officially confirmed original ads for one plate stay ambiguous',async()=>{
 const ids=['51000071','51000072'],f=fixture({initial:{'tlv-auto-korea.kg':ids.map(id=>row('https://tlv-auto-korea.kg/catalog/'+id,null,{images:[picture(id),picture(id,'003')]}))},officials:Object.fromEntries(ids.map(id=>[id,official(id)]))}),r=await f.run();assert.equal(r.code,'ENCAR_AMBIGUOUS');assert.equal(r.counts.verifiedIds,0);assert(!r.checks.some(c=>c.code==='FOUND'));assert.equal(Object.hasOwn(r,'id'),false);
});
test('verified native proof survives a failed peer search without treating missing proof as success',async()=>{
 const id='51000081',f=fixture({initial:{'encar.spb.ru':new Response('synthetic rejected',{status:401}),'tlv-auto-korea.kg':[row('https://tlv-auto-korea.kg/catalog/'+id,null,{images:[picture(id),picture(id,'003')]})]},officials:{[id]:official(id)}}),r=await f.run();assert.equal(r.code,'FOUND');assert.equal(r.id,id);assert(r.searches.some(s=>s.source==='trust'&&s.outcome==='http_error'));
});
test('bounded fallback searches new approved sources with VIN but applies only full-plate official proof',async()=>{
 const id='51000091',vin='WDDZF4KB5LA123456',url='https://familymotors.ru/catalog/synthetic-car-'+id+'/';
 const f=fixture({fallback:[row(url,'# Synthetic\nГосударственный номер '+PLATE+'\n[Original]('+native(id)+')')],officials:{[id]:official(id)}}),r=await f.run({vin});assert.equal(r.code,'FOUND');assert.equal(r.id,id);assert.equal(f.searches.length,9);assert(f.searches.some(s=>s.query.includes(vin)));assert.equal(r.counts.searchRequests,9);assert.equal(r.counts.searchResults,2);assert(r.searches.some(s=>s.source==='family'&&s.results===2));
 const wrong=fixture({fallback:[row(url,'# Synthetic\nVIN '+vin+'\n[Original]('+native(id)+')')],officials:{[id]:official(id,OTHER)}});assert.notEqual((await wrong.run({vin})).code,'FOUND');
});
test('observed numeric discovery routes may be tried but never establish plate or canonical ID',async()=>{
 const id='51000101',url='https://umex.uz/korean-vehicles/'+id;
 const f=fixture({fallback:[row(url)],officials:{[id]:official(id)}}),r=await f.run();assert.equal(r.code,'FOUND');assert.equal(r.id,id);assert.equal(f.nativeExtracts.length,1);
 const wrong=fixture({fallback:[row(url)],officials:{[id]:official(id,OTHER)}}),w=await wrong.run();assert.notEqual(w.code,'FOUND');assert.equal(w.counts.verifiedIds,0);assert.equal(Object.hasOwn(w,'candidates'),false);
});
test('exact primary evidence is ranked ahead of unrelated pages for the five-page extract budget',async()=>{
 const id='51000111',url='https://vostokdrive.by/car/'+id,initial={};for(const p of OVERSEAS_PUBLISHERS.slice(0,5))initial[p.host]=[];
 initial['encar.spb.ru']=[1,2,3].map(n=>row('https://encar.spb.ru/auto/'+(51000200+n)+'/', '# Other vehicle\n'+OTHER));initial['senatcars.ru']=[1,2,3].map(n=>row('https://senatcars.ru/korean/car/irrelevant-'+n,'# Other vehicle\n'+OTHER));initial['vostokdrive.by']=[row(url,'# Synthetic\nГосномер (Корея) '+PLATE)];
 const f=fixture({initial,foreign:{[url]:{raw_content:vostok(id)}},officials:{[id]:official(id)}}),r=await f.run();assert.equal(r.code,'FOUND');assert.equal(r.id,id);assert.equal(f.extracts[0].urls[0],url);assert(f.extracts[0].urls.length<=5);
});
test('publisher URLs reject arbitrary hosts and malformed paths; aliases are source grouped only',()=>{
 for(const value of ['https://pro100avtokorea.com/cars/any','https://umex.uz/korean-vehicles/1','https://dkauto.kr/en/catalog/51000121/reports?token=x','https://vostokdrive.by/anything/51000121','https://evil.vostokdrive.by/car/51000121','https://arbitrary.trust-encar.ru/auto/51000121/'])assert.equal(validatedOverseasSourceUrl(value),'');
 assert.equal(validatedOverseasSourceUrl('https://dkauto.kr/en/catalog/51000121/reports'),'https://dkauto.kr/en/catalog/51000121/reports');assert.equal(validatedOverseasSourceUrl('https://rnd.trust-encar.ru/auto/51000121/'),'https://rnd.trust-encar.ru/auto/51000121/');
});
test('source-bound Next Image galleries with duplicated CI prefixes are private hints requiring native proof',async()=>{
 const id='51000131',url='https://pro100avtokorea.com/cars/synthetic-model-0123456789abcdef01234567',original='https://ci.encar.com/carpicture/carpicture05/pic'+id.slice(0,4)+'/'+id+'_002.jpg?impolicy=heightRate&rh=640',image='https://pro100avtokorea.com/_next/image?url='+encodeURIComponent(original)+'&w=640&q=75';
 const f=fixture({fallback:[row(url,'# Synthetic public detail',{images:[image,image.replace('w=640','w=320')]})],officials:{[id]:official(id)}}),r=await f.run();assert.equal(r.code,'FOUND');assert.equal(r.id,id);assert.deepEqual(f.nativeExtracts.flatMap(body=>body.urls),[native(id)]);
 for(const bad of [image.replace('https://pro100avtokorea.com/','https://evil.invalid/'),image.replace(encodeURIComponent(original),encodeURIComponent(encodeURIComponent(original))),image.replace('pic5100','pic9999')]){const x=fixture({fallback:[row(url,'# Synthetic',{images:[bad]})],officials:{[id]:official(id)}});assert.notEqual((await x.run()).code,'FOUND');assert.equal(x.nativeExtracts.length,0);}
});
test('a single same-plate Senat technical document can be independently confirmed officially',async()=>{
 const id='51000141',url='https://senatcars.ru/korean/documentation/passport/synthetic-model-'+id,f=fixture({initial:{'senatcars.ru':[row(url,'# Synthetic document\nНомер регистрации: '+PLATE)]},officials:{[id]:official(id)}}),r=await f.run();assert.equal(r.code,'FOUND');assert.equal(r.id,id);assert.equal(f.nativeExtracts.length,1);assert.equal(r.checks.find(x=>x.code==='FOUND').stateShape,'official_page');
});
test('unrelated initial plate-less gallery cannot suppress a relevant fallback result',async()=>{
 const unrelated='51000151',id='51000152',url='https://familymotors.ru/catalog/synthetic-model-'+id+'/';const f=fixture({initial:{'autopotok.kg':[row('https://autopotok.kg/catalog/korea/'+unrelated,'# Synthetic unrelated vehicle',{images:[picture(unrelated),picture(unrelated,'003')]})]},fallback:[row(url,'# Synthetic\n'+PLATE+'\n[Original]('+native(id)+')')],officials:{[unrelated]:official(unrelated,OTHER),[id]:official(id)}}),r=await f.run();assert.equal(r.code,'FOUND');assert.equal(r.id,id);assert.equal(f.searches.length,9);assert(f.nativeExtracts[0].urls[0]===native(id),'Exact indexed/body identity outranks unrelated gallery metadata');
});
test('foreign read failure cannot discard an independently verified observed route candidate',async()=>{
 const id='51000161',url='https://umex.uz/korean-vehicles/'+id,f=fixture({fallback:[row(url)],foreignReply:()=>new Response('synthetic unavailable',{status:503}),officials:{[id]:official(id)}}),r=await f.run();assert.equal(r.code,'FOUND');assert.equal(r.id,id);assert.equal(f.extracts.length,1);assert.equal(f.nativeExtracts.length,1);
});
test('slow searches reserve time for foreign extraction, official confirmation and canonical recheck',async t=>{
 t.mock.timers.enable({apis:['setTimeout','Date'],now:Date.UTC(2026,11,7)});const started=Date.now(),calls=[],alias='51000171',canonical='51000172',url='https://familymotors.ru/catalog/synthetic-model-'+alias+'/';let nativeCount=0;
 const fetchImpl=async(endpoint,options)=>{const body=JSON.parse(options.body),kind=endpoint===SEARCH?(body.include_domains.length===1?'initial':'fallback'):body.include_images?'foreign':++nativeCount===1?'native':'canonical';calls.push({kind,at:Date.now()-started,body});const delay={initial:13900,fallback:6900,foreign:8900,native:7900,canonical:5900}[kind];const results=kind==='initial'?[]:kind==='fallback'?[row(url)]:kind==='foreign'?[]:body.urls.map(url=>({url,raw_content:official(canonical)}));return new Promise(resolve=>setTimeout(()=>resolve(Response.json({results})),delay));};
 const pending=probeOverseasEncarLookup({plate:PLATE,env:{TAVILY_API_KEY:KEY},fetchImpl});let done=false;void pending.then(()=>{done=true;});await setImmediate();for(let i=0;i<450&&!done;i++){t.mock.timers.tick(100);await setImmediate();}assert(done,'The bounded operation settles before its45-second total deadline');const r=await pending;assert.equal(r.code,'FOUND');assert.equal(r.id,canonical);assert(Date.now()-started<45000);const fallback=calls.filter(c=>c.kind==='fallback');assert.equal(fallback.length,2);assert.equal(fallback[0].at,fallback[1].at,'Both fallback queries share one parallel phase');assert.equal(calls.filter(c=>c.kind==='initial').length,7);assert.equal(calls.filter(c=>c.kind==='native').length,1);assert.equal(calls.filter(c=>c.kind==='canonical').length,1);
});
test('contradictory primary identity cannot use a matching search snippet to suppress bounded discovery',async()=>{
 const wrong='51000181',id='51000182',url='https://familymotors.ru/catalog/synthetic-model-'+id+'/',f=fixture({initial:{'encar.spb.ru':[row('https://encar.spb.ru/auto/'+wrong+'/', '# Other primary vehicle\n'+OTHER+'\n[Original]('+native(wrong)+')',{content:'Номер автомобиля: '+PLATE})]},fallback:[row(url,'# Correct primary vehicle\n'+PLATE+'\n[Original]('+native(id)+')')],officials:{[wrong]:official(wrong,OTHER),[id]:official(id)}}),r=await f.run();assert.equal(r.code,'FOUND');assert.equal(r.id,id);assert.equal(f.searches.length,9);assert(r.observations.some(o=>o.source==='trust'&&o.rawPlate==='other'&&o.indexedPlate==='target'));assert(f.nativeExtracts.flatMap(x=>x.urls).every(url=>url!==native(wrong)),'The rejected primary page never becomes an official lookup candidate');
});
