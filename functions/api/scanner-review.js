import { hardenAPIResponse, readBoundedBytes, sameOriginRequest } from '../_shared/api-security.js';
import { inspectOfficeImage } from '../_shared/office-image.js';
import { createServiceTelemetry } from '../_shared/service-telemetry.mjs';
import { openScannerImage, openScannerScope, scannerReviewStorage } from './scanner.js';
import { readScannerVision, scannerVisionKey } from './scanner-analysis.js';
import { classifyReview, extractReview, prepareReview } from '../_shared/scanner-review.mjs';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const fail = (code='INVALID_REQUEST')=>{throw Object.assign(Error(code),{code});};
const check = ok=>{if(!ok) fail();};
const valid = s=>typeof s==='string' && uuid.test(s);
const number = n=>Number.isInteger(n) && n>0 && n<=250;
const json = (value,status=200)=>hardenAPIResponse(Response.json(value,{status}));
const digest = async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');

export async function onRequest(context) {
  const {request,env}=context;
  let telemetry;
  try {
    if(request.method!=='POST') fail('METHOD_NOT_ALLOWED');
    if(!sameOriginRequest(request) || new URL(request.url).search || request.headers.has('content-encoding')) fail('FORBIDDEN');
    const bearer=request.headers.get('authorization')||'';
    if(!/^Bearer /i.test(bearer)) fail('UNAUTHORIZED');
    const jwt=bearer.slice(7), mime=request.headers.get('content-type')?.split(';')[0];
    const binary=['application/pdf','image/jpeg'].includes(mime);
    check(binary || mime==='application/json');
    let data;
    try {
      data=JSON.parse(binary?request.headers.get('X-Snote-Review'):new TextDecoder().decode(await readBoundedBytes(request,262144)));
    } catch {fail();}
    check(valid(data?.companyId));
    const {action,companyId,source,number:n,sources,unordered=[]}=data;
    check(!binary || action==='import' || action==='analyze');
    const scope=await openScannerScope(env,jwt,companyId), store=scannerReviewStorage(env,scope);
    const done=async result=>{
      await scope.check();
      return json({ok:true,companyId,result});
    };
    if(action==='batch') {
      check(valid(source)&&Array.isArray(data.requests)&&data.requests.length>=1&&data.requests.length<=10&&
        data.requests.every(valid)&&typeof data.ordered==='boolean');
      return done(await store.rpc('batch',{source,requests:data.requests,ordered:data.ordered}));
    }
    if(action==='history') {
      check(Number.isSafeInteger(data.offset)&&data.offset>=0&&data.offset<=1000000);
      return done(await store.rpc('history',{offset:data.offset}));
    }
    if(action==='attached') {
      check(typeof data.id==='string' && data.id.length>0 && data.id.length<=200);
      return done(await store.rpc('attached',{id:data.id}));
    }
    if(action==='import') {
      check(mime==='application/pdf' && number(data.pages));
      const bytes=await readBoundedBytes(request,16*1024*1024,{timeoutMs:45000});
      const dec=new TextDecoder();
      check(dec.decode(bytes.slice(0,5))==='%PDF-' && dec.decode(bytes.slice(-2048)).includes('%%EOF'));
      const id=crypto.randomUUID(), hash=await digest(bytes);
      await store.rpc('authorize',{});
      await scope.check();
      await store.put(id,'original.pdf',bytes,mime);
      await store.rpc('source',{source:id,pages:data.pages,hash});
      return done({source:id,pages:data.pages});
    }
    if(action==='preview'||action==='confirm') {
      check(Array.isArray(sources)&&number(sources.length)&&sources.every(valid)&&new Set(sources).size===sources.length);
      check(Array.isArray(unordered)&&unordered.every(s=>sources.includes(s)));
      const state=await store.rpc('preview',{sources});
      if(action==='preview') return done({...state,pages:classifyReview(state.pages,state.cars,unordered)});
      if(data.version!==state.version) fail('CONFLICT');
      const choices=prepareReview(state.pages,state.cars,unordered,data.choices);
      await scope.check();
      if(request.signal.aborted) fail('NETWORK');
      return done(await store.rpc('confirm',{sources,version:state.version,choices}));
    }
    check(valid(source));
    if(action==='original'||action==='image') {
      const pdf=action==='original';
      check(pdf || number(n));
      const record=await store.rpc(action,pdf?{source}:{source,number:n});
      if(pdf ? record.revision!==null : !record.object) fail('CONFLICT');
      const bytes=await store.read(source,pdf?'original.pdf':record.object,pdf?record.hash:record.pageHash);
      await scope.check();
      return hardenAPIResponse(new Response(bytes,{headers:{
        'Content-Type':pdf?'application/pdf':record.mime,'Cache-Control':'private, no-store',
        'Content-Disposition':pdf?'attachment; filename="scan.pdf"':'inline',
        'Content-Security-Policy':"default-src 'none'; sandbox"
      }}));
    }
    check(action==='analyze' && number(n));
    let image;
    if(data.batch===true) {
      check(!binary);
      const page=await store.rpc('page',{source,number:n});
      check(valid(page.scan));
      if(page.object)return done({ready:true});
      const scan=await openScannerImage(env,jwt,{companyId,id:page.scan,revision:1});
      image=await scan.read();
    } else if(data.revision!==undefined) {
      check(!binary && n===1 && Number.isInteger(data.revision) && data.revision>0);
      const scan=await openScannerImage(env,jwt,{companyId,id:source,revision:data.revision});
      const existing=await store.rpc('source',{source,number:1,pages:1,revision:scan.revision,hash:scan.sha256});
      if(existing.object) return done({ready:true});
      image=await scan.read();
    } else {
      check(mime==='image/jpeg');
      const page=await store.rpc('page',{source,number:n});
      check(!page.scan && page.revision===null && page.hash===data.originalHash);
      if(page.object) return done({ready:true});
      const bytes=await readBoundedBytes(request,5*1024*1024);
      image={bytes,...inspectOfficeImage(bytes,mime)};
    }
    telemetry=createServiceTelemetry(context,{service:'vision'});
    telemetry.authorized({userId:scope.actorId});
    const meta=await readScannerVision(image,scannerVisionKey(env),telemetry,extractReview);
    await scope.check();
    const hash=await digest(image.bytes), object=crypto.randomUUID();
    await store.put(source,object,image.bytes,image.mimeType);
    await store.rpc('store',{source,number:n,object,hash,mime:image.mimeType,...meta});
    telemetry.stage('complete');
    return telemetry.finish(await done({ready:true}));
  } catch (e) {
    const status={FORBIDDEN:403,UNAUTHORIZED:401,CONFLICT:409,INVALID_REQUEST:400,METHOD_NOT_ALLOWED:405,
      PAYLOAD_TOO_LARGE:413,UNSUPPORTED_MEDIA_TYPE:415,OCR_RATE_LIMITED:429,OCR_UPSTREAM:502,OCR_SETUP_REQUIRED:503,SETUP_REQUIRED:503};
    const code=Object.hasOwn(status,e?.code)?e.code:'NETWORK';
    const response=json({ok:false,code},status[code]||502);
    return telemetry?telemetry.finish(response):response;
  }
}
