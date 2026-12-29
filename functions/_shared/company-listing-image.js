import {hardenAPIResponse,readBoundedBytes,sameOriginRequest} from './api-security.js';
import {inspectOfficeImage,normalizeOfficeImage} from './office-image.js';

const MAX_IMAGE=10485760,MAX_JSON=4096,BUCKET='zc-vehicle-private';
const MAX_THUMBNAIL=65536,MAX_BASE64=4*Math.ceil(MAX_THUMBNAIL/3);
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const TYPES=Object.freeze({'image/jpeg':'jpg','image/png':'png','image/webp':'webp'});
const ERRORS={UNAUTHORIZED:[401,'다시 로그인해 주세요.'],FORBIDDEN:[403,'차량 사진 조회 권한을 확인해 주세요.'],INVALID_REQUEST:[400,'차량 정보를 확인해 주세요.'],CONFLICT:[409,'차량 사진이 변경되었습니다. 다시 불러와 주세요.'],PAYLOAD_TOO_LARGE:[413,'요청 크기를 확인해 주세요.'],UNSUPPORTED_MEDIA_TYPE:[415,'요청 형식을 확인해 주세요.'],SETUP_REQUIRED:[503,'차량 사진 연결 설정을 확인해 주세요.'],UPSTREAM_ERROR:[502,'차량 사진을 불러오지 못했습니다.'],METHOD_NOT_ALLOWED:[405,'지원하지 않는 요청 방식입니다.']};
const fail=code=>{throw Object.assign(new Error(code),{code});};
const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
function exact(value,keys,code='INVALID_REQUEST'){if(!plain(value)||Object.keys(value).length!==keys.length||keys.some(k=>!Object.hasOwn(value,k)))fail(code);}
function uuid(value,code='INVALID_REQUEST'){if(typeof value!=='string'||!UUID.test(value))fail(code);return value.toLowerCase();}
function identifier(value,code='INVALID_REQUEST'){if(typeof value!=='string'||value.length<1||value.length>200||!value.trim()||/[\u0000-\u001f\u007f]/.test(value)||value==='.'||value==='..')fail(code);try{encodeURIComponent(value);}catch{fail(code);}return value;}
function config(env={}){let u;try{u=new URL(env.SUPABASE_URL);}catch{fail('SETUP_REQUIRED');}const pub=env.SUPABASE_PUBLISHABLE_KEY,service=env.SUPABASE_SERVICE_ROLE_KEY;
 if(u.protocol!=='https:'||!/^[a-z0-9-]+\.supabase\.co$/.test(u.hostname)||u.pathname!=='/'||u.search||u.hash||u.username||u.password||u.port||typeof pub!=='string'||typeof service!=='string'||!pub||!service||pub===service||[pub,service].some(v=>v.length>8192||/[\r\n]/.test(v)))fail('SETUP_REQUIRED');return{url:u.origin,pub,service};}
function databaseError(response,data){if(response.status===401)fail('UNAUTHORIZED');if(response.status===403||data?.code==='42501')fail('FORBIDDEN');if(response.status===409||data?.code==='40001')fail('CONFLICT');if(data?.code==='22023')fail('INVALID_REQUEST');if(['PGRST202','PGRST204','42P01','42703','42883','55000'].includes(data?.code))fail('SETUP_REQUIRED');fail('UPSTREAM_ERROR');}
async function upstream(c,path,{jwt,body,binary=false,signal,maxJson=8192}={}){
 const controller=new AbortController(),abort=()=>controller.abort(),timer=setTimeout(abort,15000);
 let rejectAbort;const cancelled=new Promise((_resolve,reject)=>{rejectAbort=()=>reject(new Error('aborted'));controller.signal.addEventListener('abort',rejectAbort,{once:true});});
 const bounded=work=>Promise.race([work,cancelled]);
 signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
 try{
  const response=await bounded(fetch(c.url+path,{method:binary?'GET':'POST',redirect:'manual',cache:'no-store',signal:controller.signal,
   headers:{apikey:jwt?c.pub:c.service,Authorization:'Bearer '+(jwt||c.service),...(!binary?{'Content-Type':'application/json'}:{})},...(!binary?{body:JSON.stringify(body)}:{})}));
  if(response.status>=300&&response.status<400){void response.body?.cancel().catch(()=>{});fail('UPSTREAM_ERROR');}
  let raw;try{raw=await bounded(readBoundedBytes(response,response.ok?(binary?MAX_IMAGE:maxJson):8192,{timeoutMs:15000}));}catch{fail('UPSTREAM_ERROR');}
  if(binary&&response.status===404)return{missing:true};
  if(binary&&response.ok)return{bytes:raw,mimeType:(response.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase()};
  let data;try{data=raw.length?JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw)):null;}catch{fail('UPSTREAM_ERROR');}
  if(!response.ok)databaseError(response,data);return data;
 }catch(error){if(ERRORS[error?.code])throw error;fail('UPSTREAM_ERROR');}
 finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);controller.signal.removeEventListener('abort',rejectAbort);}
}
async function authorize(c,jwt,companyId,signal){const value=await upstream(c,'/rest/v1/rpc/snote_company_listing_thumbnail_context',{jwt,body:{p_company:companyId},signal});
 exact(value,['ok','companyId','actorId','sessionId'],'UPSTREAM_ERROR');if(value.ok!==true||value.companyId!==companyId)fail('FORBIDDEN');return{companyId,actorId:uuid(value.actorId,'UPSTREAM_ERROR'),sessionId:uuid(value.sessionId,'UPSTREAM_ERROR')};}
function checkedPhoto(value,target){
 if(value===null)return null;
 exact(value,['mediaId','mediaOwnerId','path','mimeType','size','createdAt'],'UPSTREAM_ERROR');
 const mediaId=identifier(value.mediaId,'UPSTREAM_ERROR'),mediaOwnerId=uuid(value.mediaOwnerId,'UPSTREAM_ERROR');
 if(!Object.hasOwn(TYPES,value.mimeType)||!Number.isSafeInteger(value.size)||value.size<1||value.size>MAX_IMAGE||typeof value.createdAt!=='string'||!/^\d{4}-\d\d-\d\dT/.test(value.createdAt)||!Number.isFinite(Date.parse(value.createdAt)))fail('UPSTREAM_ERROR');
 const path=[target.companyId,mediaOwnerId,encodeURIComponent(target.id),encodeURIComponent(mediaId)+'.'+TYPES[value.mimeType]].join('/');
 if(value.path!==path)fail('UPSTREAM_ERROR');return{mediaId,mediaOwnerId,path,mimeType:value.mimeType,size:value.size,createdAt:value.createdAt};
}
function checkedThumbnail(value){
 if(typeof value!=='string'||value.length>MAX_BASE64)return null;
 try{
  const bytes=Uint8Array.from(atob(value),ch=>ch.charCodeAt(0));
  const info=inspectOfficeImage(bytes,'image/webp',{maxBytes:MAX_THUMBNAIL});
  if(info.width===400&&info.height===250)return bytes;
 }catch{}
 return null;
}
async function pointer(c,scope,target,signal,withThumbnail=false){
 const document=Object.hasOwn(target,'kind');
 const body={p_actor:scope.actorId,p_session:scope.sessionId,p_company:scope.companyId,p_owner:target.ownerId,p_id:target.id,...(document?{p_kind:target.kind}:{})};
 let value,thumbnail=null;
 if(withThumbnail&&!document){
  let result;
  try{result=await upstream(c,'/rest/v1/rpc/snote_company_listing_photo_thumbnail',{body,signal,maxJson:8192+MAX_BASE64});}
  catch(error){
   // Existing installations can still use the original pointer during rollout.
   if(error.code==='SETUP_REQUIRED')return pointer(c,scope,target,signal);
   throw error;
  }
  exact(result,['pointer','webp'],'UPSTREAM_ERROR');
  value=result.pointer;thumbnail=result.webp;
 }else value=await upstream(c,'/rest/v1/rpc/'+(document?'snote_company_listing_document_pointer':'snote_company_listing_thumbnail_pointer'),{body,signal});
 exact(value,['ok','companyId','ownerId','id',...(document?['kind']:[]),'photo'],'UPSTREAM_ERROR');
 if(value.ok!==true||value.companyId!==scope.companyId||value.ownerId!==target.ownerId||value.id!==target.id||document&&value.kind!==target.kind)fail('FORBIDDEN');
 const photo=checkedPhoto(value.photo,target);
 return {photo,thumbnail:photo&&checkedThumbnail(thumbnail)};
}
export function createCompanyListingImageHandler({document=false}={}){return async function onRequest(context){
 try{
  const{request,env}=context;if(request.method!=='POST')fail('METHOD_NOT_ALLOWED');
  if(!sameOriginRequest(request)||request.headers.get('Content-Encoding')&&request.headers.get('Content-Encoding')!=='identity')fail('FORBIDDEN');
  if((request.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase()!=='application/json')fail('UNSUPPORTED_MEDIA_TYPE');
  const bearer=request.headers.get('Authorization')||'';if(!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/i.test(bearer)||bearer.length>8200)fail('UNAUTHORIZED');
  let body;try{body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await readBoundedBytes(request,MAX_JSON)));}catch(e){if(e.code==='PAYLOAD_TOO_LARGE')throw e;fail('INVALID_REQUEST');}
  exact(body,['companyId','ownerId','id',...(document?['kind']:[])]);const target={companyId:uuid(body.companyId),ownerId:uuid(body.ownerId),id:identifier(body.id)},c=config(env),jwt=bearer.slice(7);
  if(document){if(!['registration','inspection1','inspection2'].includes(body.kind))fail('INVALID_REQUEST');target.kind=body.kind;}
  const scope=await authorize(c,jwt,target.companyId,request.signal),{photo,thumbnail}=await pointer(c,scope,target,request.signal,!document);
  if(photo===null)return hardenAPIResponse(new Response(null,{status:204}));
  let bytes=thumbnail;
  if(!bytes){
   const asset=await upstream(c,'/storage/v1/object/'+BUCKET+'/'+photo.path.split('/').map(encodeURIComponent).join('/'),{binary:true,signal:request.signal});
   if(!asset.missing){
    if(asset.mimeType!==photo.mimeType||asset.bytes.length!==photo.size)fail('UPSTREAM_ERROR');
    bytes=asset.bytes;
    try{if(document)inspectOfficeImage(bytes,photo.mimeType,{maxBytes:MAX_IMAGE});else bytes=normalizeOfficeImage(bytes,photo.mimeType,{maxBytes:MAX_IMAGE}).bytes;}catch{fail('UPSTREAM_ERROR');}
   }
  }
  const refreshed=await authorize(c,jwt,target.companyId,request.signal);
  if(refreshed.actorId!==scope.actorId||refreshed.sessionId!==scope.sessionId)fail('FORBIDDEN');
  const {photo:current}=await pointer(c,refreshed,target,request.signal);if(JSON.stringify(current)!==JSON.stringify(photo))fail('CONFLICT');
  if(request.signal.aborted)fail('UPSTREAM_ERROR');
  if(!bytes)return hardenAPIResponse(new Response(null,{status:204}));
  const mimeType=thumbnail?'image/webp':photo.mimeType;
  return hardenAPIResponse(new Response(bytes,{headers:{'Content-Type':mimeType,'Content-Length':String(bytes.length),'Content-Disposition':'inline; filename="vehicle-'+(document?target.kind:'thumbnail')+'.'+TYPES[mimeType]+'"'}}));
 }catch(error){const code=ERRORS[error?.code]?error.code:'UPSTREAM_ERROR',[status,message]=ERRORS[code];return hardenAPIResponse(Response.json({ok:false,code,error:message},{status}));}
};}
