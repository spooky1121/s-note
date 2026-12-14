import { createEncarRequestDiagnostics, createEncarPendingLookup, encarLookupScopeKey } from '../_shared/encar-request-state.mjs';
import { inspectAPIRequest, hardenAPIResponse, readBoundedBytes } from '../_shared/api-security.js';
import { findOverseasEncarAdvertisement, probeOverseasEncarLookup, overseasLookupConfigured, validatedOverseasSourceUrl, validatedSenatSearchUrl, OVERSEAS_PUBLISHERS, OVERSEAS_LOOKUP_LIMITS, MAX_EXCLUDED_IDS } from '../_shared/encar-id-overseas.mjs';
import { createServiceTelemetry } from '../_shared/service-telemetry.mjs';
import { findEncarListAdvertisement, normalizeEncarListHints, encarListUsable } from '../_shared/encar-id-list.mjs';

// Search fixed overseas listing sources and verify their primary full-plate
// and original Encar ID evidence. Only bounded evidence and public links leave.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PLATE=/^(?:(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주))?[0-9]{2,3}[가-힣][0-9]{4}$/;
const MESSAGES={AUTH_REQUIRED:'로그인이 필요합니다.',AUTH_FAILED:'로그인을 다시 확인해 주세요.',STAFF_REQUIRED:'현재 계정의 사용 권한을 확인해 주세요.',AUTH_UNAVAILABLE:'로그인 정보를 확인하지 못했습니다.',INVALID_REQUEST:'차량번호를 확인해 주세요.',LOOKUP_NOT_CONFIGURED:'광고 ID 검색 서버 설정을 확인해 주세요.',BROWSER_UNAVAILABLE:'광고 검색 서버에 연결하지 못했습니다.',BROWSER_BUSY:'다른 광고 검색이 진행 중입니다. 잠시 후 다시 확인해 주세요.',UPSTREAM_RATE_LIMITED:'Cloudflare 검색 브라우저가 요청을 제한했습니다. Cloudflare 사용량·요금제를 확인해 주세요.',NOT_FOUND:'광고 ID를 찾지 못했습니다.',PROVIDERS_UNAVAILABLE:'외부 사이트의 검색 응답을 확인하지 못했습니다.',REQUEST_TIMEOUT:'광고 ID 검색 시간이 초과됐습니다.',REQUEST_ABORTED:'광고 ID 검색을 취소했습니다.'};
Object.assign(MESSAGES,{
 INVALID_PLATE:'차량번호를 확인해 주세요.',
 SEARCH_NOT_CONFIGURED:'광고 검색 서비스 설정을 확인해 주세요.',
 SEARCH_AUTH_FAILED:'광고 검색 서비스의 인증 설정을 확인해 주세요.',
 SEARCH_RATE_LIMITED:'광고 검색 서비스의 요청 한도에 도달했습니다. 잠시 후 다시 확인해 주세요.',
 SEARCH_UNAVAILABLE:'차량번호 검색 응답을 확인하지 못했습니다.',
 SEARCH_NO_CANDIDATE:'검색 결과에서 원본 엔카 광고를 확인할 후보를 얻지 못했습니다.',
 ENCAR_ACCESS_BLOCKED:'엔카에서 광고 확인 요청의 접근을 제한했습니다.',
 ENCAR_RATE_LIMITED:'엔카에서 광고 확인 요청을 제한했습니다. 잠시 후 다시 확인해 주세요.',
 ENCAR_UNAVAILABLE:'엔카의 차량 정보를 확인하지 못했습니다.',
 ENCAR_ID_UNVERIFIED:'해외 매물 원문에서 차량번호와 원본 엔카 광고 ID를 확인하지 못했습니다.',
 ENCAR_AMBIGUOUS:'동일 차량번호의 해외 매물에 서로 다른 엔카 광고 ID가 있어 확정하지 못했습니다.',
 BROWSER_DAILY_LIMIT:'Cloudflare 검색 브라우저의 하루 사용 한도에 도달했습니다. Cloudflare 사용량·요금제를 확인해 주세요.',
 BROWSER_AUTH_FAILED:'GLOAR 검색용 Browser Run 인증 설정을 확인해 주세요.',
 GLOAR_ACCESS_BLOCKED:'GLOAR에서 자동 검색을 제한하고 있습니다. 잠시 후 다시 확인해 주세요.',
 GLOAR_INPUT_MISSING:'GLOAR 차량번호 검색창을 찾지 못했습니다.',
 GLOAR_INPUT_UNAVAILABLE:'GLOAR 차량번호 검색창이 아직 준비되지 않았습니다.',
 GLOAR_INPUT_UNCONFIRMED:'GLOAR 검색창에 차량번호가 입력되지 않았습니다.',
 GLOAR_FOCUS_FAILED:'GLOAR 차량번호 검색창을 선택하지 못했습니다.',
 GLOAR_ENTER_FAILED:'GLOAR에 차량번호 검색을 요청하지 못했습니다.',
 GLOAR_NAVIGATION_BLOCKED:'GLOAR 검색 결과의 주소를 확인하지 못했습니다.',
 GLOAR_SEARCH_UNCONFIRMED:'GLOAR의 차량번호 검색 결과를 확인하지 못했습니다.',
 GLOAR_ID_UNVERIFIED:'차량은 찾았지만 원본 엔카 광고 ID를 확인하지 못했습니다.',
 GLOAR_AMBIGUOUS:'동일 차량번호의 광고가 여러 개여서 광고 ID를 확정하지 못했습니다.',
 GLOAR_UNAVAILABLE:'GLOAR 검색 응답을 확인하지 못했습니다.'
});
const STATUS={AUTH_REQUIRED:401,AUTH_FAILED:401,STAFF_REQUIRED:403,AUTH_UNAVAILABLE:502,INVALID_REQUEST:400,INVALID_PLATE:400,LOOKUP_NOT_CONFIGURED:503,SEARCH_NOT_CONFIGURED:503,SEARCH_AUTH_FAILED:502,SEARCH_RATE_LIMITED:429,SEARCH_UNAVAILABLE:502,SEARCH_NO_CANDIDATE:422,ENCAR_ACCESS_BLOCKED:502,ENCAR_RATE_LIMITED:429,ENCAR_UNAVAILABLE:502,ENCAR_ID_UNVERIFIED:422,ENCAR_AMBIGUOUS:409,BROWSER_UNAVAILABLE:502,BROWSER_AUTH_FAILED:502,BROWSER_BUSY:503,UPSTREAM_RATE_LIMITED:429,BROWSER_DAILY_LIMIT:429,NOT_FOUND:200,PROVIDERS_UNAVAILABLE:502,REQUEST_TIMEOUT:504,REQUEST_ABORTED:408,GLOAR_ACCESS_BLOCKED:502};
const REPORT_CODES=new Set(['FOUND','INVALID_PLATE','SEARCH_NOT_CONFIGURED','SEARCH_AUTH_FAILED','SEARCH_RATE_LIMITED','SEARCH_UNAVAILABLE','SEARCH_NO_CANDIDATE','ENCAR_ACCESS_BLOCKED','ENCAR_RATE_LIMITED','ENCAR_UNAVAILABLE','ENCAR_ID_UNVERIFIED','ENCAR_AMBIGUOUS','REQUEST_ABORTED','REQUEST_TIMEOUT','REPORT_UNAVAILABLE']);
const REPORT_STAGES=new Set(['configuration','search','verification','complete']);
const CHECK_CODES=new Set(['FOUND','ENCAR_ID_MISMATCH','ENCAR_PLATE_MISMATCH','ENCAR_DUMMY','ENCAR_NOT_ADVERTISING','ENCAR_STATUS_UNVERIFIED','ENCAR_STATE_MISSING','ENCAR_ACCESS_BLOCKED','ENCAR_RATE_LIMITED','ENCAR_UNAVAILABLE']);
const CHECK_SHAPES=new Set(['preloaded','next_data','missing','official_json','official_page','overseas_page']);
const REPORT_SOURCES=new Set(OVERSEAS_PUBLISHERS.map(value=>value.id));
const SOURCE_LIMITS={pages:OVERSEAS_LOOKUP_LIMITS.pages,rawPages:OVERSEAS_LOOKUP_LIMITS.pages,plateMatchedPages:OVERSEAS_LOOKUP_LIMITS.pages,explicitIdPages:OVERSEAS_LOOKUP_LIMITS.pages,photoIdPages:OVERSEAS_LOOKUP_LIMITS.pages,extractedPages:5,failedExtractPages:5};
const OBSERVATION_PLATES=new Set(['missing','target','other','multiple']);
const OBSERVATION_ORIGINS=new Set(['encar','other','missing','conflicting']);
const OBSERVATION_REASONS=new Set(['no_body','raw_plate_conflict','indexed_plate_missing','indexed_field_unmatched','origin_missing','origin_conflict','gallery_missing','id_missing','matched','page_conflict']);
const SEARCH_OUTCOMES=new Set(['complete','timeout','network_error','http_error','invalid_response','aborted']);
const ERROR_REPORT_CODES=new Set(['SEARCH_NO_CANDIDATE','ENCAR_ID_UNVERIFIED','ENCAR_AMBIGUOUS','SEARCH_UNAVAILABLE','SEARCH_AUTH_FAILED','SEARCH_RATE_LIMITED']);
function simpleReport(value,excludeIds=[]){
 const unavailable=()=>({code:'REPORT_UNAVAILABLE',stage:'verification',counts:{searchRequests:0,searchResults:0,candidateIds:0,nativeRequests:0,verifiedIds:0}});
 try{
  const excluded=new Set(excludeIds);
  if(!value||typeof value!=='object'||Array.isArray(value))return unavailable();
  const {code,stage,counts:inputCounts,upstreamStatus,id,checks:inputChecks,sources:inputSources,observations:inputObservations,searches:inputSearches,candidates:inputCandidates,sourceLinks:inputSourceLinks}=value;
  if(!REPORT_CODES.has(code)||!REPORT_STAGES.has(stage)||!inputCounts||typeof inputCounts!=='object'||Array.isArray(inputCounts))return unavailable();
  const counts={};for(const [key,maximum]of [['searchRequests',OVERSEAS_LOOKUP_LIMITS.searchRequests],['searchResults',OVERSEAS_LOOKUP_LIMITS.searchResults],['candidateIds',6],['nativeRequests',6],['verifiedIds',6]]){const count=inputCounts[key];if(!Number.isSafeInteger(count)||count<0||count>maximum)return unavailable();counts[key]=count;}
  if(counts.verifiedIds>counts.nativeRequests||counts.nativeRequests>counts.candidateIds)return unavailable();
  const report={code,stage,counts};
  if(Number.isInteger(upstreamStatus)&&upstreamStatus>=100&&upstreamStatus<=599)report.upstreamStatus=upstreamStatus;
  if(report.code==='FOUND'){if(report.stage!=='complete'||counts.verifiedIds!==1||counts.nativeRequests<1||typeof id!=='string'||!/^[1-9][0-9]{5,11}$/.test(id))return unavailable();if(excluded.has(id))return unavailable();report.id=id;}
  if(inputChecks!==undefined){
   if(!Array.isArray(inputChecks)||inputChecks.length>6||inputChecks.length>counts.nativeRequests)return unavailable();
   const checks=[],ids=new Set();
   for(const input of inputChecks){
    if(!input||typeof input!=='object'||Array.isArray(input))return unavailable();
    const {id:checkId,code:checkCode,upstreamStatus:checkStatus,stateShape,preloadedMarker,nextDataMarker}=input;
    if(typeof checkId!=='string'||!/^[1-9][0-9]{5,11}$/.test(checkId)||ids.has(checkId)||excluded.has(checkId)||!CHECK_CODES.has(checkCode)||!CHECK_SHAPES.has(stateShape)||typeof preloadedMarker!=='boolean'||typeof nextDataMarker!=='boolean')return unavailable();
    if(checkStatus!==undefined&&(!Number.isInteger(checkStatus)||checkStatus<100||checkStatus>599))return unavailable();
    if(stateShape==='preloaded'&&!preloadedMarker||stateShape==='next_data'&&!nextDataMarker||['official_json','official_page','overseas_page'].includes(stateShape)&&(preloadedMarker||nextDataMarker)||checkCode==='FOUND'&&!['official_json','official_page','overseas_page'].includes(stateShape))return unavailable();
    const check={id:checkId,code:checkCode,...(checkStatus!==undefined?{upstreamStatus:checkStatus}:{}),stateShape,preloadedMarker,nextDataMarker};checks.push(check);ids.add(checkId);
   }
   const verified=checks.filter(check=>check.code==='FOUND');
   if(verified.length!==counts.verifiedIds||report.code==='FOUND'&&verified[0]?.id!==report.id)return unavailable();
   report.checks=checks;
  }
  if(inputSources!==undefined){
   if(!Array.isArray(inputSources)||inputSources.length>REPORT_SOURCES.size)return unavailable();
   const sources=[],seen=new Set();let pages=0,extracted=0,failed=0;
   for(const input of inputSources){
    if(!input||typeof input!=='object'||Array.isArray(input))return unavailable();
    const source=input.source;if(!REPORT_SOURCES.has(source)||seen.has(source))return unavailable();
    const row={source};for(const [key,maximum]of Object.entries(SOURCE_LIMITS)){const count=input[key];if(!Number.isSafeInteger(count)||count<0||count>maximum)return unavailable();row[key]=count;}
    if(row.rawPages>row.pages||row.plateMatchedPages>row.rawPages||row.explicitIdPages>row.plateMatchedPages||row.photoIdPages>row.plateMatchedPages||row.extractedPages>row.pages||row.failedExtractPages>row.pages)return unavailable();
    pages+=row.pages;extracted+=row.extractedPages;failed+=row.failedExtractPages;sources.push(row);seen.add(source);
   }
   if(pages>counts.searchResults||extracted>5||failed>5)return unavailable();report.sources=sources;
  }
  if(inputObservations!==undefined){
   if(!Array.isArray(inputObservations)||inputObservations.length>OVERSEAS_LOOKUP_LIMITS.observations)return unavailable();
   const observations=[];
   for(const input of inputObservations){
    if(!input||typeof input!=='object'||Array.isArray(input))return unavailable();
    const {source,pageIndex,phase,rawPlate,indexedPlate,indexedFieldMatched,indexedStandaloneMatched,rawContentPresent,indexedContentPresent,origin,publisherIdHint,imageArrayPresent,ciImagesPresent,multiViewPresent,reason,urlId}=input;
    if(!REPORT_SOURCES.has(source)||!Number.isSafeInteger(pageIndex)||pageIndex<0||pageIndex>=OVERSEAS_LOOKUP_LIMITS.pages||!['search','extract'].includes(phase)||!OBSERVATION_PLATES.has(rawPlate)||!OBSERVATION_PLATES.has(indexedPlate)||!OBSERVATION_ORIGINS.has(origin)||!OBSERVATION_REASONS.has(reason))return unavailable();
    if([indexedFieldMatched,indexedStandaloneMatched,rawContentPresent,indexedContentPresent,publisherIdHint,imageArrayPresent,ciImagesPresent,multiViewPresent].some(value=>typeof value!=='boolean'))return unavailable();
    if(urlId!==undefined&&(typeof urlId!=='string'||!/^[1-9][0-9]{5,11}$/.test(urlId)||!REPORT_SOURCES.has(source)))return unavailable();
    observations.push({source,pageIndex,phase,rawPlate,indexedPlate,indexedFieldMatched,indexedStandaloneMatched,rawContentPresent,indexedContentPresent,origin,publisherIdHint,imageArrayPresent,ciImagesPresent,multiViewPresent,reason,...(urlId!==undefined&&!excluded.has(urlId)?{urlId}:{})});
   }
   report.observations=observations;
  }
  if(inputSearches!==undefined){
   if(!Array.isArray(inputSearches)||inputSearches.length>REPORT_SOURCES.size)return unavailable();
   const searches=[],seen=new Set();
   for(const input of inputSearches){
    if(!input||typeof input!=='object'||Array.isArray(input))return unavailable();
    const {source,outcome,results,elapsedMs,upstreamStatus:status}=input;
    if(!REPORT_SOURCES.has(source)||seen.has(source)||!SEARCH_OUTCOMES.has(outcome)||!Number.isSafeInteger(results)||results<0||results>OVERSEAS_LOOKUP_LIMITS.sourceResults||outcome!=='complete'&&results!==0||!Number.isSafeInteger(elapsedMs)||elapsedMs<0||elapsedMs>45000)return unavailable();
    if(status!==undefined&&(!Number.isInteger(status)||status<100||status>599||outcome==='complete'&&(status<200||status>299)))return unavailable();
    searches.push({source,outcome,results,elapsedMs,...(status!==undefined?{upstreamStatus:status}:{})});seen.add(source);
   }
   report.searches=searches;
  }
  if(inputCandidates!==undefined){
   if(!Array.isArray(inputCandidates)||inputCandidates.length>6||inputCandidates.length>counts.candidateIds)return unavailable();
   const candidates=[],ids=new Set();
   for(const input of inputCandidates){
    if(!input||typeof input!=='object'||Array.isArray(input))return unavailable();
    const {id:candidateId,source}=input;
    if(typeof candidateId!=='string'||!/^[1-9][0-9]{5,11}$/.test(candidateId)||ids.has(candidateId)||excluded.has(candidateId)||!REPORT_SOURCES.has(source))return unavailable();
    candidates.push({id:candidateId,source});ids.add(candidateId);
   }
   report.candidates=candidates;
  }
  if(inputSourceLinks!==undefined){
   if(!Array.isArray(inputSourceLinks)||inputSourceLinks.length>3||inputSourceLinks.length>counts.searchResults)return unavailable();
   const sourceLinks=[],urls=new Set();
   for(const input of inputSourceLinks){
    if(!input||typeof input!=='object'||Array.isArray(input))return unavailable();
    const {source,url:inputUrl}=input,url=validatedSenatSearchUrl(inputUrl);
    if(source!=='senat'||!url||urls.has(url))return unavailable();
    // Decode once, including escaped digits beside opaque non-UTF8 URL data.
    const decoded=url.replace(/%([0-9a-f]{2})/gi,(_,byte)=>String.fromCharCode(Number.parseInt(byte,16)));
    if([...decoded.matchAll(/[0-9]+/g)].some(match=>excluded.has(match[0])))continue;
    sourceLinks.push({source:'senat',url});urls.add(url);
   }
   report.sourceLinks=sourceLinks;
   const bytes=()=>new TextEncoder().encode(JSON.stringify(report)).byteLength;
   while(bytes()>15000&&report.observations?.length)report.observations.pop();
   if(bytes()>15000)return unavailable();
  }
  while(new TextEncoder().encode(JSON.stringify(report)).byteLength>15000&&report.observations?.length)report.observations.pop();
  if(new TextEncoder().encode(JSON.stringify(report)).byteLength>15000)return unavailable();
  return report;
 }catch{return unavailable();}
}
function failureReport(value,code,excludeIds=[]){
 if(!ERROR_REPORT_CODES.has(code))return undefined;
 try{const report=simpleReport(value?.report,excludeIds);return report.code===code?report:undefined;}catch{return undefined;}
}
const fail=(code,status)=>Object.assign(new Error(code),{code,status});
function json(value,status=200){return hardenAPIResponse(new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json; charset=utf-8','X-Snote-Release':'2.309'}}));}
function error(code,status=502,retryAfter,report){const body={ok:false,status:code==='NOT_FOUND'?'not_found':'error',code,error:MESSAGES[code]||MESSAGES.PROVIDERS_UNAVAILABLE,...(report?{report}:{})};if(report&&new TextEncoder().encode(JSON.stringify(body)).byteLength>16384)delete body.report;const response=json(body,status);if(code==='UPSTREAM_RATE_LIMITED'||code==='BROWSER_DAILY_LIMIT'||code==='BROWSER_BUSY'||code==='SEARCH_RATE_LIMITED'||code==='ENCAR_RATE_LIMITED')response.headers.set('Retry-After',String(Number.isInteger(retryAfter)?Math.max(1,Math.min(code==='BROWSER_DAILY_LIMIT'?86400:3600,retryAfter)):20));return response;}
function abortScope(parent,milliseconds){const controller=new AbortController(),deadlineAt=Date.now()+milliseconds,abort=()=>controller.abort(parent?.reason);parent?.addEventListener('abort',abort,{once:true});if(parent?.aborted)abort();const timer=setTimeout(()=>controller.abort(fail('REQUEST_TIMEOUT',504)),milliseconds);return{signal:controller.signal,deadlineAt,dispose(){clearTimeout(timer);parent?.removeEventListener('abort',abort);}};}
async function boundedJson(url,headers,signal){
 const scope=abortScope(signal,5000);
 try{const response=await fetch(url,{method:'GET',headers,signal:scope.signal,redirect:'manual',cache:'no-store'});if(!response.ok)throw fail(response.status===401?'AUTH_FAILED':'AUTH_UNAVAILABLE',response.status===401?401:502);const bytes=await readBoundedBytes(response,65536,{timeoutMs:5000});return JSON.parse(new TextDecoder().decode(bytes));}
 catch(e){if(signal.aborted||e?.code==='AUTH_FAILED'||e?.code==='AUTH_UNAVAILABLE')throw e;throw fail('AUTH_UNAVAILABLE',502);}
 finally{scope.dispose();}
}
async function authorize(request,env,signal,diagnostic){
 const origin=typeof env.SUPABASE_URL==='string'?env.SUPABASE_URL.trim().replace(/\/$/,''):'',key=typeof env.SUPABASE_PUBLISHABLE_KEY==='string'?env.SUPABASE_PUBLISHABLE_KEY.trim():'';
 if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(origin)||!key||key.length>8192)throw fail('AUTH_UNAVAILABLE',503);
 const authorization=request.headers.get('Authorization')||'';if(!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/i.test(authorization))throw fail('AUTH_REQUIRED',401);
 const headers={apikey:key,Authorization:authorization},user=await boundedJson(origin+'/auth/v1/user',headers,signal);
 if(!UUID.test(user?.id||'')||user.is_anonymous===true)throw fail('AUTH_FAILED',401);
 diagnostic.stage('membership');
 const url=new URL(origin+'/rest/v1/zc_members');url.searchParams.set('select','user_id,company_id,role,active');url.searchParams.set('user_id','eq.'+user.id);url.searchParams.set('active','eq.true');url.searchParams.set('limit','1');
 const rows=await boundedJson(url.href,headers,signal),member=Array.isArray(rows)&&rows.find(row=>row.user_id===user.id&&UUID.test(row.company_id||'')&&row.active===true&&['admin','dealer','accountant'].includes(row.role));if(!member)throw fail('STAFF_REQUIRED',403);
 return {userId:user.id,companyId:member.company_id,role:member.role};
}
function verifiedResult(result,plate,excludeIds=[]){
 if(result?.status!=='found'||result.plate!==plate||!['overseas','encar'].includes(result.provider)||excludeIds.includes(result.id)||typeof result.id!=='string'||!/^[1-9][0-9]{5,11}$/.test(result.id)||typeof result.sourceUrl!=='string')return false;
 // v2.363: the public-list route is confirmed on the official detail page of exactly this ID.
 if(result.provider==='encar')return result.sourceUrl==='https://fem.encar.com/cars/detail/'+result.id;
 const source=validatedOverseasSourceUrl(result.sourceUrl);return !!source&&source===result.sourceUrl;
}
export function createEncarIdHandler({lookup=findOverseasEncarAdvertisement,probe=probeOverseasEncarLookup,listLookup=findEncarListAdvertisement,logger,now}={}){
 // v2.363: Encar's public list first when the car's own year/mileage hints exist, then the
 // unchanged overseas route with whatever remains of the same 45-second request budget.
 const ordered=async options=>{
  if(encarListUsable(options.hints)){
   let listed=null;try{listed=await listLookup({plate:options.plate,hints:options.hints,excludeIds:options.excludeIds||[],signal:options.signal,deadlineAt:options.deadlineAt});}catch{listed=null;}
   if(options.signal.aborted||listed?.status==='aborted')throw fail('REQUEST_ABORTED',408);
   if(listed?.status==='found')return listed;
   if(listed?.status==='ambiguous')throw fail('ENCAR_AMBIGUOUS',409);
  }
  const {hints,...rest}=options;return lookup(rest);
 };
 const join=createEncarPendingLookup();
 const simple=async options=>{try{return await probe(options);}catch(e){if(options.signal.aborted)throw e;if(e?.code==='REQUEST_TIMEOUT')throw fail('REQUEST_TIMEOUT',504);if(e?.code==='REQUEST_ABORTED'||e?.name==='AbortError')throw fail('REQUEST_ABORTED',408);return null;}};
 return async function onRequest(context){
  const {request,env={}}=context,diagnostic=createEncarRequestDiagnostics({logger,now}),telemetry=createServiceTelemetry(context,{service:'encar',now});
  const finish=(response,details)=>telemetry.finish(diagnostic.finish(response),details);
  const checked=inspectAPIRequest(request);if(checked.response)return finish(checked.response);
  // Presence only: no secret values, Auth traffic, browser launch or vehicle data.
  if(request.method==='GET')return json({ok:true,configured:overseasLookupConfigured(env),provider:'overseas',release:'2.309'});
  const scope=abortScope(request.signal,45000);let excludeIds=Object.freeze([]);
  try{
   const bytes=await readBoundedBytes(request,2048,{timeoutMs:5000});telemetry.bytes({requestBytes:bytes.byteLength});let body;try{body=JSON.parse(new TextDecoder().decode(bytes));}catch{throw fail('INVALID_REQUEST',400);}
   if(!body||typeof body!=='object'||Array.isArray(body)||typeof body.plate!=='string'||body.plate.length>40)throw fail('INVALID_REQUEST',400);
   const fields=Object.keys(body),diagnosticOnly=body.diagnostic==='simple';
   if(!fields.every(key=>['plate','vin','diagnostic','excludeIds','hints'].includes(key))||Object.hasOwn(body,'diagnostic')&&!diagnosticOnly)throw fail('INVALID_REQUEST',400);
   const plate=body.plate.normalize('NFKC').replace(/[\s-]+/g,'');if(!PLATE.test(plate))throw fail('INVALID_REQUEST',400);
   const vin=Object.hasOwn(body,'vin')&&typeof body.vin==='string'?body.vin.normalize('NFKC').trim().toUpperCase():'';
   if(Object.hasOwn(body,'vin')&&!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin))throw fail('INVALID_REQUEST',400);
   if(Object.hasOwn(body,'excludeIds')){if(!Array.isArray(body.excludeIds)||body.excludeIds.length>MAX_EXCLUDED_IDS||body.excludeIds.some(id=>typeof id!=='string'||!/^[1-9][0-9]{5,11}$/.test(id))||new Set(body.excludeIds).size!==body.excludeIds.length)throw fail('INVALID_REQUEST',400);excludeIds=Object.freeze([...body.excludeIds].sort());}
   let hints=null;try{hints=normalizeEncarListHints(body.hints);}catch{throw fail('INVALID_REQUEST',400);}
   if(hints&&!Object.keys(hints).length)hints=null;
   diagnostic.stage('auth');const actor=await authorize(request,env,scope.signal,diagnostic);telemetry.authorized(actor);
   diagnostic.stage('lookup');const identity={plate,...(vin?{vin}:{}),...(excludeIds.length?{excludeIds}:{})},key=await encarLookupScopeKey({actor,env,parameters:diagnosticOnly?{...identity,diagnostic:'simple'}:hints?{...identity,hints}:identity}),waitUntil=typeof context.waitUntil==='function'?promise=>context.waitUntil(promise):undefined;
   const result=await join({key,signal:scope.signal,waitUntil,operation:signal=>diagnosticOnly?simple({...identity,env,signal,deadlineAt:scope.deadlineAt}):ordered({...identity,...(hints?{hints}:{}),env,signal,waitUntil,deadlineAt:scope.deadlineAt})});
   diagnostic.stage('verification');
   if(scope.signal.aborted)throw fail('REQUEST_ABORTED',408);
   if(diagnosticOnly){const report=simpleReport(result,excludeIds);if(report.code==='REQUEST_ABORTED'||report.code==='REQUEST_TIMEOUT')throw fail(report.code,STATUS[report.code]);return finish(json({ok:true,status:'diagnostic',report}),{ok:report.code==='FOUND',adId:null,stage:'provider'});}
   if(verifiedResult(result,plate,excludeIds)){diagnostic.stage('complete');return finish(json({ok:true,status:'found',plate,id:result.id,provider:result.provider}),{ok:true,adId:result.id});}
   return finish(error('ENCAR_ID_UNVERIFIED',STATUS.ENCAR_ID_UNVERIFIED));
  }catch(e){if(scope.signal.aborted)return finish(error(request.signal.aborted?'REQUEST_ABORTED':'REQUEST_TIMEOUT',request.signal.aborted?408:504));if(e?.code==='PAYLOAD_TOO_LARGE')return finish(error('INVALID_REQUEST',413));const code=Object.hasOwn(MESSAGES,e?.code)&&e.code!=='NOT_FOUND'?e.code:'PROVIDERS_UNAVAILABLE';return finish(error(code,e?.status===503?503:STATUS[code]||502,e?.retryAfter,failureReport(e,code,excludeIds)),code==='GLOAR_ACCESS_BLOCKED'?{stage:'blocked'}:undefined);}finally{scope.dispose();}
 };
}
export const onRequest=createEncarIdHandler();
