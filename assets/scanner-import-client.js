/* A confirmed own vehicle may receive explicitly chosen company scanner documents. */
(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else if(!root.SnoteScannerImportClient)root.SnoteScannerImportClient=api;})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i,NIL='00000000-0000-0000-0000-000000000000',MAX=5*1024*1024;
 const PLATE=/^(?:(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)\d{1,3}|\d{2,3})[가나다라마거너더러머버서어저고노도로모보소오조구누두루무부수우주아바사자배하허호]\d{4}$/;
 const GROUPS=Object.freeze({registration:'registration','performance-1':'inspection1','performance-2':'inspection2'}),TITLES=Object.freeze({registration:'자동차등록증','performance-1':'성능기록부 1장','performance-2':'성능기록부 2장'}),EXT=Object.freeze({'image/jpeg':'jpg','image/png':'png','image/webp':'webp'});
 const CANDIDATE_KEYS=['id','revision','documentType','group','plate','filename','mimeType','size','createdAt'];
 const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value),exact=(value,keys)=>plain(value)&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
 const uuid=value=>typeof value==='string'&&UUID.test(value)&&value.toLowerCase()!==NIL,revision=value=>Number.isSafeInteger(value)&&value>=1&&value<2147483647;
 const fail=(code,uncertain)=>Object.assign(Error(code),{code,...(typeof uncertain==='boolean'?{uncertain}:{})});
 function timestamp(value){if(typeof value!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?Z$/.test(value)||value.startsWith('0000')||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,19)!==value.slice(0,19))throw fail('SCANNER_INVALID_RESPONSE');return value;}
 function koreanDate(value){const fields=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(value)).map(p=>[p.type,p.value]));return fields.year+'-'+fields.month+'-'+fields.day;}
 function candidate(value,plate){
  if(!exact(value,CANDIDATE_KEYS)||!uuid(value.id)||!revision(value.revision)||!Object.hasOwn(GROUPS,value.documentType)||value.group!==GROUPS[value.documentType]||typeof value.plate!=='string'||!PLATE.test(value.plate)||value.plate!==plate||!Object.hasOwn(EXT,value.mimeType)||!Number.isSafeInteger(value.size)||value.size<1||value.size>MAX)throw fail('SCANNER_INVALID_RESPONSE');
  const createdAt=timestamp(value.createdAt),expected=TITLES[value.documentType]+plate+'(스캔'+koreanDate(createdAt)+').'+EXT[value.mimeType];if(value.filename!==expected)throw fail('SCANNER_INVALID_RESPONSE');
  return Object.freeze({...value,id:value.id.toLowerCase(),createdAt});
 }
 function mutationError(error){if(typeof error?.uncertain==='boolean')return error;const code=typeof error?.code==='string'?error.code:'NETWORK';return fail(code,!/^(?:INVALID_REQUEST|CONFLICT|FORBIDDEN|UNAUTHORIZED|SETUP_REQUIRED|BUSY|PAYLOAD_TOO_LARGE|UNSUPPORTED_MEDIA_TYPE|METHOD_NOT_ALLOWED|SCANNER_INVALID_INPUT|SCANNER_CONTEXT_CHANGED)$/.test(code));}
 function create(options={}){
  if(typeof options.current!=='function'||typeof options.request!=='function'||typeof options.companyId!=='function'||typeof options.ownerId!=='function')throw fail('SCANNER_INVALID_INPUT');let state=null;
  const current=(context,check=()=>true)=>{try{return options.current(context)===true&&check()===true;}catch{return false;}};
  function scope(context){let companyId,ownerId;try{companyId=options.companyId(context);ownerId=options.ownerId(context);}catch{throw fail('SCANNER_CONTEXT_CHANGED',false);}if(!plain(context)||context.ready!==true||typeof context.key!=='string'||!context.key||context.key.length>8192||!uuid(companyId)||!uuid(ownerId)||typeof context.carId!=='string'||!context.carId||context.carId.length>200||/[\u0000-\u001f\u007f]/.test(context.carId)||typeof context.plate!=='string'||!PLATE.test(context.plate))throw fail('SCANNER_CONTEXT_CHANGED',false);return Object.freeze({key:context.key,companyId,ownerId,carId:context.carId,plate:context.plate});}
  function ensure(context,check){if(!current(context,check))throw fail('SCANNER_CONTEXT_CHANGED',false);const bound=scope(context);if(!state||state.context!==context||Object.keys(bound).some(key=>state.scope[key]!==bound[key]))state={context,scope:bound,rows:new Map(),version:0,mutating:false};return state;}
  function assert(context,s,check){if(state!==s||!current(context,check)||Object.keys(s.scope).some(key=>scope(context)[key]!==s.scope[key]))throw fail('SCANNER_CONTEXT_CHANGED',false);}
  function envelope(value,s,keys){if(!exact(value,keys)||value.ok!==true||value.companyId!==s.scope.companyId||value.ownerId!==s.scope.ownerId||value.carId!==s.scope.carId||value.plate!==s.scope.plate)throw fail('SCANNER_INVALID_RESPONSE');return value;}
  async function candidates(context,check=()=>true){
   const s=ensure(context,check);if(s.mutating)throw fail('BUSY',false);const version=s.version;
   const raw=await options.request(context,{action:'candidates'},check);assert(context,s,check);const data=envelope(raw,s,['ok','companyId','ownerId','carId','plate','candidates','existingGroups','truncated']);if(version!==s.version)throw fail('SCANNER_STALE');
   if(!Array.isArray(data.candidates)||data.candidates.length>15||!Array.isArray(data.existingGroups)||data.existingGroups.length>3||data.existingGroups.some(group=>!Object.values(GROUPS).includes(group))||new Set(data.existingGroups).size!==data.existingGroups.length||typeof data.truncated!=='boolean')throw fail('SCANNER_INVALID_RESPONSE');
   const rows=data.candidates.map(value=>candidate(value,s.scope.plate)),seen=new Set(),counts=new Map();for(const row of rows){if(seen.has(row.id)||data.existingGroups.includes(row.group))throw fail('SCANNER_INVALID_RESPONSE');seen.add(row.id);const count=(counts.get(row.group)||0)+1;if(count>5)throw fail('SCANNER_INVALID_RESPONSE');counts.set(row.group,count);}s.rows=new Map(rows.map(row=>[row.id,row]));
   return Object.freeze({...data,candidates:Object.freeze(rows),existingGroups:Object.freeze(data.existingGroups.slice())});
  }
  async function importDocument(context,value,check=()=>true){
   const s=ensure(context,check);if(!exact(value,['requestId','id','revision','documentType','group'])||!uuid(value.requestId)||!uuid(value.id)||!revision(value.revision)||!Object.hasOwn(GROUPS,value.documentType)||value.group!==GROUPS[value.documentType])throw fail('SCANNER_INVALID_INPUT',false);
   const row=s.rows.get(value.id.toLowerCase());if(!row||['revision','documentType','group'].some(key=>value[key]!==row[key]))throw fail('CONFLICT',false);if(s.mutating)throw fail('BUSY',false);s.mutating=true;s.version++;
   try{
    const raw=await options.request(context,{action:'import',...value,id:row.id},check);assert(context,s,check);const data=envelope(raw,s,['ok','companyId','ownerId','carId','plate','requestId','id','revision','documentType','group','status','duplicate']);
    if(data.requestId!==value.requestId||data.id!==row.id||data.revision!==row.revision||data.documentType!==row.documentType||data.group!==row.group||!['linked','existing'].includes(data.status)||typeof data.duplicate!=='boolean')throw fail('SCANNER_INVALID_RESPONSE',true);
    for(const[id,entry]of s.rows)if(entry.group===row.group)s.rows.delete(id);return Object.freeze({...data});
   }catch(error){throw mutationError(error);}finally{if(state===s)s.mutating=false;}
  }
  function reset(){state=null;}
  return Object.freeze({candidates,importDocument,reset});
 }
 return Object.freeze({create,candidate,GROUPS,TITLES,MAX_BYTES:MAX});
});
