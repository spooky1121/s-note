import test,{before,beforeEach,after} from 'node:test';
import assert from 'node:assert/strict';
import {onRequest} from '../functions/api/company-listing-thumbnail.js';
import {inspectOfficeImage} from '../functions/_shared/office-image.js';
import {API_POLICIES,API_OBSERVATION_PATHS,inspectAPIRequest} from '../functions/_shared/api-security.js';
const COMPANY='10000000-0000-4000-8000-000000000001',OWNER='20000000-0000-4000-8000-000000000001',ACTOR='20000000-0000-4000-8000-000000000002',SESSION='30000000-0000-4000-8000-000000000001';
const ENV={SUPABASE_URL:'https://thumbnail-test.supabase.co',SUPABASE_PUBLISHABLE_KEY:'synthetic-public',SUPABASE_SERVICE_ROLE_KEY:'synthetic-service-secret'};
const ORIGIN='https://thumbnail.example',ENDPOINT='/api/company-listing-thumbnail',JWT='synthetic.verified.jwt',BODY={companyId:COMPANY,ownerId:OWNER,id:'synthetic-car'};
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
const JPEG=Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/2wBDAQMDAwQDBAgEBAgQCwkLEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBD/wAARCAABAAIDAREAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAACP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAVAQEBAAAAAAAAAAAAAAAAAAAEB//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AHAEqb//2Q==','base64');
const WEBP=Buffer.from('UklGRh4AAABXRUJQVlA4TBEAAAAvAQAAAAdQxJpVtf+BiOh/AAA=','base64');
const THUMBNAIL='UklGRiQAAABXRUJQVlA4TBgAAAAvj0E+EAcQEREQEiT+P28kov8Z//nP/ys=';
// Synthetic camera-style data after the complete outer JPEG, never a real photo.
const JPEG_TRAILER=Buffer.alloc(27682,0x37);
Buffer.from('00000018ftypmp42synthetic-motion-payload').copy(JPEG_TRAILER);
Buffer.from('<html><script>PRIVATE_TRAILER_SENTINEL</script></html>').copy(JPEG_TRAILER,300);
const CAMERA_JPEG=Buffer.concat([JPEG,JPEG_TRAILER]);
let originalFetch,state;
const photo=(bytes=PNG,mimeType='image/png',target=BODY,mediaId='synthetic-photo')=>({mediaId,mediaOwnerId:OWNER,path:[target.companyId,OWNER,encodeURIComponent(target.id),encodeURIComponent(mediaId)+'.'+({'image/png':'png','image/jpeg':'jpg','image/webp':'webp'})[mimeType]].join('/'),mimeType,size:bytes.length,createdAt:'2026-01-01T00:00:00.000Z'});
function reset(){state={calls:[],contextCalls:0,pointerCalls:0,photo:photo(),bytes:PNG,mime:'image/png',target:BODY};}
before(()=>{originalFetch=globalThis.fetch;globalThis.fetch=async(input,init={})=>{
 const url=new URL(input),h=new Headers(init.headers),body=init.body?JSON.parse(init.body):null;assert.equal(url.origin,ENV.SUPABASE_URL,'Only synthetic Supabase is contacted');assert.equal(init.redirect,'manual');assert.equal(init.cache,'no-store');state.calls.push({path:url.pathname,body,method:init.method,signal:init.signal});
 if(state.throwFetch)throw Error(ENV.SUPABASE_SERVICE_ROLE_KEY+' upstream error');if(state.hangFetch)return new Promise(()=>{});
 if(url.pathname.endsWith('/snote_company_listing_thumbnail_context')){
  assert.equal(h.get('apikey'),ENV.SUPABASE_PUBLISHABLE_KEY);state.contextCalls++;
  if(h.get('authorization')!=='Bearer '+JWT)return Response.json({code:'42501'},{status:401});
  if(state.contextDeny||body.p_company!==state.target.companyId||state.contextCalls>1&&state.revoke)return Response.json({code:'42501'},{status:403});
  return Response.json(state.contextOverride||{ok:true,companyId:state.target.companyId,actorId:state.contextCalls>1&&state.switchActor?OWNER:ACTOR,sessionId:state.contextCalls>1&&state.switchSession?ACTOR:SESSION});
 }
 assert.equal(h.get('apikey'),ENV.SUPABASE_SERVICE_ROLE_KEY);assert.equal(h.get('authorization'),'Bearer '+ENV.SUPABASE_SERVICE_ROLE_KEY);
 const withThumbnail=url.pathname.endsWith('/snote_company_listing_photo_thumbnail');
 if(withThumbnail&&state.noMigration)return Response.json({code:'PGRST202'},{status:404});
 if(withThumbnail||url.pathname.endsWith('/snote_company_listing_thumbnail_pointer')){
  assert.deepEqual(body,{p_actor:ACTOR,p_session:SESSION,p_company:state.target.companyId,p_owner:state.target.ownerId,p_id:state.target.id});state.pointerCalls++;
  if(state.pointerDeny||state.pointerCalls>1&&state.latePointerDeny)return Response.json({code:'42501'},{status:403});
  const pointer=state.pointerOverride||{ok:true,companyId:state.target.companyId,ownerId:state.target.ownerId,id:state.target.id,photo:state.pointerCalls>1&&Object.hasOwn(state,'changed')?state.changed:state.photo};
  return Response.json(withThumbnail?{pointer,webp:state.webp??null}:pointer);
 }
 assert.equal(init.method,'GET');assert.equal(url.pathname,'/storage/v1/object/zc-vehicle-private/'+state.photo.path.split('/').map(encodeURIComponent).join('/'));assert.equal(url.search,'');assert.equal(url.hash,'');
 if(state.onStorage)state.onStorage();if(state.redirect)return new Response(null,{status:302,headers:{Location:'https://not-allowed.example/private'}});if(state.missing)return Response.json({error:'synthetic missing'},{status:404});
 if(state.chunkedOversize)return new Response(new ReadableStream({start(controller){controller.enqueue(new Uint8Array(10485760));controller.enqueue(new Uint8Array(1));controller.close();}}),{headers:{'Content-Type':state.mime}});
 return new Response(state.bytes,{headers:{'Content-Type':state.mime,...(state.contentLength?{'Content-Length':state.contentLength}:{})}});
};});
beforeEach(reset);after(()=>{globalThis.fetch=originalFetch;});
async function call(body=BODY,{headers={},method='POST',raw,env=ENV,signal}={}){
 const response=await onRequest({request:new Request(ORIGIN+ENDPOINT,{method,headers:{Origin:ORIGIN,Authorization:'Bearer '+JWT,'Content-Type':'application/json',...headers},...(method==='POST'?{body:raw??JSON.stringify(body)}:{}),...(signal?{signal}:{})}),env});
 const binary=response.ok&&response.status!==204;return{response,status:response.status,...(response.status===204?{}:binary?{bytes:new Uint8Array(await response.arrayBuffer())}:{body:await response.json()})};
}
function privateResponse(result){assert.match(result.response.headers.get('Cache-Control'),/no-store/);assert.match(result.response.headers.get('Cache-Control'),/private/);assert.equal(result.response.headers.get('X-Content-Type-Options'),'nosniff');assert.equal(result.response.headers.get('Referrer-Policy'),'no-referrer');assert.equal(result.response.headers.get('Cross-Origin-Resource-Policy'),'same-origin');assert.equal(result.response.headers.get('Location'),null);assert.equal(result.response.headers.get('Set-Cookie'),null);if(result.body)for(const v of[ENV.SUPABASE_SERVICE_ROLE_KEY,ENV.SUPABASE_URL,'storage/v1','snote_private',state.photo?.path])if(v)assert(!JSON.stringify(result.body).includes(v));}

test('actual endpoint returns selected JPEG, PNG and WebP bytes with two live authorization and pointer checks',async()=>{
 for(const[bytes,mime]of[[PNG,'image/png'],[JPEG,'image/jpeg'],[WEBP,'image/webp']]){reset();state.bytes=bytes;state.mime=mime;state.photo=photo(bytes,mime);const result=await call();assert.equal(result.status,200);assert.deepEqual(result.bytes,new Uint8Array(bytes));assert.equal(result.response.headers.get('Content-Type'),mime);assert.equal(result.response.headers.get('Content-Length'),String(bytes.length));assert.equal(state.contextCalls,2);assert.equal(state.pointerCalls,2);assert.equal(state.calls.length,5);privateResponse(result);}
});
test('private 400×250 thumbnail skips the original download and still rechecks session and exact source',async()=>{
 state.webp=THUMBNAIL;
 const r=await call();
 assert.equal(r.status,200);
 assert.deepEqual(r.bytes,new Uint8Array(Buffer.from(THUMBNAIL,'base64')));
 assert.equal(r.response.headers.get('Content-Type'),'image/webp');
 assert.equal(r.response.headers.get('Content-Length'),String(r.bytes.length));
 assert.match(r.response.headers.get('Content-Disposition'),/vehicle-thumbnail\.webp/);
 assert.deepEqual(state.calls.map(x=>x.path.split('/').at(-1)),[
  'snote_company_listing_thumbnail_context','snote_company_listing_photo_thumbnail',
  'snote_company_listing_thumbnail_context','snote_company_listing_thumbnail_pointer'
 ]);
 privateResponse(r);
 // Include a valid, ignorable RIFF chunk up to the 64 KiB thumbnail limit.
 // Larger than the metadata-only 8 KiB RPC response budget.
 const padded=Buffer.alloc(65536);
 const length=Buffer.from(THUMBNAIL,'base64').copy(padded);
 padded.writeUInt32LE(padded.length-8,4);
 padded.write('JUNK',length);padded.writeUInt32LE(padded.length-length-8,length+4);
 reset();state.webp=padded.toString('base64');
 const largest=await call();assert.equal(largest.status,200);
 assert.deepEqual(largest.bytes,new Uint8Array(padded));assert(state.calls.every(c=>c.method==='POST'));
 for(const change of [{revoke:true},{switchActor:true},{switchSession:true},{latePointerDeny:true},{changed:null},{changed:photo(PNG,'image/png',BODY,'replacement')}]){
  reset();Object.assign(state,{webp:THUMBNAIL},change);
  const denied=await call();assert([403,409].includes(denied.status));assert.equal(denied.bytes,undefined);
  assert(state.calls.every(c=>c.method==='POST'));privateResponse(denied);
 }
});
test('absent migration or invalid thumbnail falls back to the verified source only',async()=>{
 for(const fallback of [{noMigration:true},{webp:'!invalid'},{webp:PNG.toString('base64')},{webp:WEBP.toString('base64')},{webp:'A'.repeat(87388)}]){
  reset();Object.assign(state,fallback);const r=await call();
  assert.equal(r.status,200);assert.deepEqual(r.bytes,new Uint8Array(PNG));
  assert.equal(r.response.headers.get('Content-Type'),'image/png');
  assert.equal(state.calls.filter(x=>x.method==='GET').length,1);privateResponse(r);
 }
 reset();state.webp='A'.repeat(100000);
 const over=await call();assert.equal(over.status,502);assert.equal(over.bytes,undefined);privateResponse(over);
 reset();state.webp=THUMBNAIL;state.photo=null;
 const empty=await call();assert.equal(empty.status,204);assert.equal(empty.bytes,undefined);privateResponse(empty);
});
test('camera JPEG with a 27,682-byte appended payload returns only its complete JPEG prefix',async()=>{
 state.bytes=CAMERA_JPEG;state.mime='image/jpeg';state.photo=photo(CAMERA_JPEG,'image/jpeg');
 const result=await call();assert.equal(result.status,200);assert.deepEqual(result.bytes,new Uint8Array(JPEG));
 assert.equal(result.response.headers.get('Content-Type'),'image/jpeg');assert.equal(result.response.headers.get('Content-Length'),String(JPEG.length));
 assert.equal(Buffer.from(result.bytes).includes(Buffer.from('PRIVATE_TRAILER_SENTINEL')),false,'Appended HTML or camera payload is never returned');
 assert.equal(state.photo.size,CAMERA_JPEG.length,'The stored pointer describes the complete original, not the normalized response');
 assert.equal(state.contextCalls,2);assert.equal(state.pointerCalls,2);assert.equal(state.calls.length,5);privateResponse(result);
});
test('JPEG normalization checks the complete original size before trimming and preserves strict document validation',async()=>{
 state.bytes=CAMERA_JPEG;state.mime='image/jpeg';state.photo=photo(CAMERA_JPEG,'image/jpeg');state.photo.size=JPEG.length;
 const result=await call();assert.equal(result.status,502);assert.equal(result.bytes,undefined);assert.equal(state.calls.length,3);privateResponse(result);
 assert.throws(()=>inspectOfficeImage(new Uint8Array(CAMERA_JPEG),'image/jpeg'),e=>e.code==='UNSUPPORTED_MEDIA_TYPE','Shared office-image validation must still reject appended JPEG data by default');
});
test('embedded JPEG EOI bytes inside metadata cannot truncate the returned outer image',async()=>{
 const metadata=Buffer.from([255,254,0,8,65,255,217,66,67,68]);
 const prefix=Buffer.concat([JPEG.subarray(0,2),metadata,JPEG.subarray(2)]),original=Buffer.concat([prefix,JPEG_TRAILER]);
 assert.equal(inspectOfficeImage(new Uint8Array(prefix),'image/jpeg').mimeType,'image/jpeg');
 state.bytes=original;state.mime='image/jpeg';state.photo=photo(original,'image/jpeg');const result=await call();
 assert.equal(result.status,200);assert.deepEqual(result.bytes,new Uint8Array(prefix));assert.equal(result.response.headers.get('Content-Length'),String(prefix.length));privateResponse(result);
});
test('PNG and WebP with an appended camera or HTML payload remain rejected',async()=>{
 for(const[bytes,mime]of[[PNG,'image/png'],[WEBP,'image/webp']]){reset();state.bytes=Buffer.concat([bytes,JPEG_TRAILER]);state.mime=mime;state.photo=photo(state.bytes,mime);const result=await call();assert.equal(result.status,502);assert.equal(result.bytes,undefined);privateResponse(result);}
});
test('no selected photo or a missing storage object uses private 204 without returning metadata',async()=>{
 state.photo=null;let r=await call();assert.equal(r.status,204);assert.equal(state.calls.length,2);privateResponse(r);reset();state.missing=true;r=await call();assert.equal(r.status,204);assert.equal(state.contextCalls,2);assert.equal(state.pointerCalls,2);privateResponse(r);
});
test('same-origin, bearer, exact JSON shape, identifiers and bounded request body reject before upstream requests',async()=>{
 for(const options of[{method:'GET'},{headers:{Origin:'https://foreign.example'}},{headers:{'Sec-Fetch-Site':'cross-site'}},{headers:{Authorization:''}},{headers:{'Content-Type':'text/plain'}},{headers:{'Content-Encoding':'gzip'}},{raw:'{'},{raw:'x'.repeat(4097)}]){state.calls=[];const r=await call(BODY,options);assert(r.status>=400);assert.equal(state.calls.length,0);privateResponse(r);}
 for(const body of[null,[],{...BODY,extra:true},{...BODY,companyId:'invalid'},{...BODY,ownerId:'invalid'},...['',' ','.','..','x'.repeat(201),'bad\nvalue','\ud800'].map(id=>({...BODY,id}))]){state.calls=[];const r=await call(body);assert.equal(r.status,400,JSON.stringify(body));assert.equal(state.calls.length,0);privateResponse(r);}
});
test('forged authorization, forbidden context and target mismatches cannot reach storage or reveal server credentials',async()=>{
 let r=await call(BODY,{headers:{Authorization:'Bearer forged.invalid.jwt'}});assert.equal(r.status,401);privateResponse(r);reset();state.contextDeny=true;r=await call();assert.equal(r.status,403);privateResponse(r);reset();state.pointerDeny=true;r=await call();assert.equal(r.status,403);assert.equal(state.calls.length,2);privateResponse(r);
 for(const patch of[{companyId:ACTOR},{ownerId:ACTOR},{id:'wrong-target'}]){reset();state.pointerOverride={ok:true,...BODY,photo:state.photo,...patch};r=await call();assert.equal(r.status,403);assert.equal(state.calls.length,2);privateResponse(r);}
 reset();state.throwFetch=true;r=await call();assert.equal(r.status,502);privateResponse(r);reset();r=await call(BODY,{env:{...ENV,SUPABASE_PUBLISHABLE_KEY:ENV.SUPABASE_SERVICE_ROLE_KEY}});assert.equal(r.status,503);assert.equal(state.calls.length,0);privateResponse(r);
});
test('canonical names containing encoded slashes and percent signs remain literal object names, never URL controls',async()=>{
 state.target={...BODY,id:'합성 /%?+# 차량'};state.photo=photo(PNG,'image/png',state.target,'합성 /%?# 사진');const r=await call(state.target);assert.equal(r.status,200);assert(state.calls.find(x=>x.method==='GET').path.includes('%252F'));assert.deepEqual(r.bytes,new Uint8Array(PNG));privateResponse(r);
});
test('untrusted pointer MIME, size, fields and paths fail closed before any storage request',async()=>{
 for(const patch of[{path:'https://foreign.example/secret'},{path:state.photo.path+'?token=secret'},{path:state.photo.path.replace(COMPANY,ACTOR)},{mediaOwnerId:ACTOR},{mediaId:'other'},{mimeType:'image/svg+xml'},{size:10485761},{size:0},{size:'12'},{createdAt:'not-a-date'},{extra:'hidden'}]){reset();state.photo={...state.photo,...patch};const r=await call();assert.equal(r.status,502,JSON.stringify(patch));assert.equal(state.calls.length,2);privateResponse(r);}
});
test('storage redirects, oversized streams, MIME mismatch, malformed and appended containers never return photo bytes',async()=>{
 for(const configure of[()=>{state.redirect=true;},()=>{state.chunkedOversize=true;},()=>{state.contentLength='10485761';},()=>{state.mime='image/svg+xml';},()=>{state.bytes=Buffer.from('not an image');state.photo.size=state.bytes.length;},()=>{state.bytes=Buffer.concat([PNG,Buffer.from('appended')]);state.photo.size=state.bytes.length;},()=>{state.bytes=JPEG;state.photo.size=JPEG.length;},()=>{state.bytes=PNG.subarray(0,PNG.length-1);}]){reset();configure();const r=await call();assert.equal(r.status,502);assert.equal(r.bytes,undefined);privateResponse(r);}
});
test('post-fetch account, session, selected photo and metadata changes suppress the prepared bytes',async()=>{
 for(const configure of[()=>{state.revoke=true;},()=>{state.switchActor=true;},()=>{state.switchSession=true;},()=>{state.latePointerDeny=true;},()=>{state.changed=null;},()=>{state.changed={...state.photo,createdAt:'2026-01-02T00:00:00.000Z'};},()=>{state.changed={...state.photo,size:PNG.length+1};},()=>{state.changed=photo(PNG,'image/png',BODY,'new-photo');}]){reset();configure();const r=await call();assert([403,409].includes(r.status));assert.equal(r.bytes,undefined);privateResponse(r);}
});
test('normalized camera JPEG bytes stay suppressed after access revocation or a selected-original metadata change',async()=>{
 for(const configure of[()=>{state.revoke=true;},()=>{state.switchSession=true;},()=>{state.latePointerDeny=true;},()=>{state.changed={...state.photo,createdAt:'2026-01-02T00:00:00.000Z'};},()=>{state.changed={...state.photo,size:CAMERA_JPEG.length+1};}]){
  reset();state.bytes=CAMERA_JPEG;state.mime='image/jpeg';state.photo=photo(CAMERA_JPEG,'image/jpeg');configure();
  const result=await call();assert([403,409].includes(result.status));assert.equal(result.bytes,undefined);assert.equal(state.contextCalls,2);privateResponse(result);
 }
});
test('request cancellation and an upstream that ignores abort are bounded without leaking prepared bytes',async()=>{
 const controller=new AbortController();state.onStorage=()=>controller.abort();const aborted=await call(BODY,{signal:controller.signal});assert.equal(aborted.status,502);assert.equal(aborted.bytes,undefined);privateResponse(aborted);
 reset();state.hangFetch=true;const original=globalThis.setTimeout;globalThis.setTimeout=(callback,ms,...args)=>original(callback,ms===15000?1:ms,...args);try{const result=await call();assert.equal(result.status,502);assert.equal(result.bytes,undefined);privateResponse(result);}finally{globalThis.setTimeout=original;}
});
test('office image default remains 5 MiB while thumbnail explicitly accepts a valid 5–10 MiB JPEG',async()=>{
 const segment=Buffer.alloc(60004);segment[0]=255;segment[1]=254;segment.writeUInt16BE(60002,2);const large=Buffer.concat([JPEG.subarray(0,2),...Array(100).fill(segment),JPEG.subarray(2)]);assert(large.length>5242880&&large.length<10485760);
 assert.throws(()=>inspectOfficeImage(new Uint8Array(large),'image/jpeg'),e=>e.code==='PAYLOAD_TOO_LARGE');assert.equal(inspectOfficeImage(new Uint8Array(large),'image/jpeg',{maxBytes:10485760}).mimeType,'image/jpeg');
 for(const maxBytes of[0,-1,10485761,Infinity,'10485760'])assert.throws(()=>inspectOfficeImage(new Uint8Array(PNG),'image/png',{maxBytes}),e=>e.code==='PAYLOAD_TOO_LARGE');state.bytes=large;state.mime='image/jpeg';state.photo=photo(large,'image/jpeg');const r=await call();assert.equal(r.status,200);assert.equal(r.bytes.length,large.length);privateResponse(r);
});
test('middleware allows only small authenticated POST requests and excludes private thumbnails from telemetry',()=>{
 assert.deepEqual(API_POLICIES[ENDPOINT].methods,['POST']);assert.equal(API_POLICIES[ENDPOINT].maximum,4096);assert(API_POLICIES[ENDPOINT].limit>=60);assert.equal(API_OBSERVATION_PATHS.includes(ENDPOINT),false);const request=new Request(ORIGIN+ENDPOINT,{method:'POST',headers:{Origin:ORIGIN,'Content-Type':'application/json',Authorization:'Bearer '+JWT},body:JSON.stringify(BODY)});assert.equal(inspectAPIRequest(request).response,undefined);
});
