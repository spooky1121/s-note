/* Dealer-owned form metadata; original image bytes are requested only on demand. */
(function(root,factory){'use strict';const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;else root.SnoteDealerFormsClient=api;})(typeof window==='object'?window:globalThis,function(root){
 'use strict';
 const TYPES=Object.freeze({'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}),MAX_BYTES=5*1024*1024,MAX_DOCUMENTS=100,TITLE_LIMIT=120,UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
 const fail=code=>Object.assign(Error(code),{code});
 const uuid=value=>typeof value==='string'&&UUID.test(value)?value.toLowerCase():null;
 const text=(value,max,filename=false)=>typeof value==='string'&&!!value.trim()&&Array.from(value).length<=max&&!(filename?/[\\/\u0000-\u001f\u007f]/:/[\u0000-\u001f\u007f]/).test(value);
 function record(raw){
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||!uuid(raw.id)||raw.revision!==1||!text(raw.title,TITLE_LIMIT)||raw.title!==raw.title.trim()||!text(raw.filename,180,true)||!Object.hasOwn(TYPES,raw.mimeType)||!Number.isSafeInteger(raw.size)||raw.size<1||raw.size>MAX_BYTES||typeof raw.createdAt!=='string'||raw.createdAt.length>40||!/^\d{4}-\d{2}-\d{2}T/.test(raw.createdAt)||!Number.isFinite(Date.parse(raw.createdAt)))throw fail('CLIENT_INVALID_RESPONSE');
  return Object.freeze({id:uuid(raw.id),revision:1,title:raw.title,filename:raw.filename,mimeType:raw.mimeType,size:raw.size,createdAt:raw.createdAt});
 }
 const sameRecord=(a,b)=>['id','revision','title','filename','mimeType','size','createdAt'].every(key=>a[key]===b[key]);
 function create(options={}){
  let state=null;
  const guard=(context,check=()=>true)=>{try{return options.current(context)===true&&check()===true;}catch{return false;}};
  function reset(){state=null;}
  function ensure(context){
   if(!context||typeof context.key!=='string'||!context.key||!guard(context)){reset();throw fail('CLIENT_CONTEXT_CHANGED');}
   let companyId,ownerId;try{companyId=uuid(options.companyId(context));ownerId=uuid(options.ownerId(context));}catch{}
   if(!companyId||!ownerId){reset();throw fail('CLIENT_CONTEXT_CHANGED');}
   if(state?.key!==context.key||state.companyId!==companyId||state.ownerId!==ownerId)state={key:context.key,companyId,ownerId,rows:new Map(),deleted:new Map(),loaded:false,pending:null,version:0,mutating:false};
   return state;
  }
  function assert(context,s,check){if(state!==s||!guard(context,check))throw fail('CLIENT_CONTEXT_CHANGED');}
  function envelope(s,data){if(!data||data.ok!==true||uuid(data.companyId)!==s.companyId||uuid(data.ownerId)!==s.ownerId)throw fail('CLIENT_INVALID_RESPONSE');return data;}
  function load(context,check=()=>true){
   let s;try{s=ensure(context);assert(context,s,check);}catch(error){return Promise.reject(error);}
   if(s.mutating)return Promise.reject(fail('BUSY'));if(s.pending)return s.pending;const version=s.version;
   const task=(async()=>{const raw=await options.request(context,{action:'list'},check);assert(context,s,check);const data=envelope(s,raw);
    if(!Array.isArray(data.documents)||data.documents.length>MAX_DOCUMENTS)throw fail('CLIENT_INVALID_RESPONSE');
    const rows=data.documents.map(record);if(new Set(rows.map(row=>row.id)).size!==rows.length)throw fail('CLIENT_INVALID_RESPONSE');
    if(s.version!==version)throw fail('CLIENT_CONTEXT_CHANGED');
    // A previously acknowledged deletion must never be undone by a stale list.
    if(rows.some(row=>s.deleted.has(row.id)))throw fail('CONFLICT');
    s.rows=new Map(rows.map(row=>[row.id,row]));s.loaded=true;return {complete:true,documents:rows};
   })().finally(()=>{if(state===s&&s.pending===task)s.pending=null;});s.pending=task;return task;
  }
  async function mutate(context,action,value,check=()=>true){
   const s=ensure(context);assert(context,s,check);
   if(!value||!uuid(value.requestId))throw fail('CLIENT_INVALID_INPUT');
   let title,id;
   if(action==='upload'){
    title=typeof value.title==='string'?value.title.trim():'';
    if(!text(title,TITLE_LIMIT)||!text(value.file?.name,180,true))throw fail('CLIENT_INVALID_INPUT');
    if(!(value.file instanceof root.Blob)||!Object.hasOwn(TYPES,value.file.type)||value.file.size<1||value.file.size>MAX_BYTES)throw fail('CLIENT_INVALID_IMAGE');
   }else{
    id=uuid(value.id);if(!id||value.revision!==1)throw fail('CLIENT_INVALID_INPUT');
    if(!s.rows.has(id)&&s.deleted.get(id)!==uuid(value.requestId))throw fail('CONFLICT');
   }
   if(s.mutating)throw fail('BUSY');s.mutating=true;s.version++;s.pending=null;
   try{
    const payload=action==='upload'?{action,requestId:uuid(value.requestId),title,file:value.file}:{action,id,revision:1,requestId:uuid(value.requestId)};
    const raw=await options.request(context,payload,check);assert(context,s,check);const data=envelope(s,raw);if(typeof data.duplicate!=='boolean')throw fail('CLIENT_INVALID_RESPONSE');
    if(action==='upload'){
     const row=record(data.document);if(row.title!==title||row.filename!==value.file.name||row.mimeType!==value.file.type||row.size!==value.file.size)throw fail('CLIENT_INVALID_RESPONSE');
     if(s.deleted.has(row.id))throw fail('CONFLICT');const known=s.rows.get(row.id);
     if(known&&!sameRecord(known,row))throw fail('CONFLICT');if(!known&&s.rows.size>=MAX_DOCUMENTS)throw fail('CLIENT_INVALID_RESPONSE');
     const saved=known||row;s.rows.set(row.id,saved);return {ok:true,companyId:s.companyId,ownerId:s.ownerId,document:saved,duplicate:data.duplicate};
    }
    if(uuid(data.id)!==id||data.revision!==2||data.deleted!==true)throw fail('CLIENT_INVALID_RESPONSE');
    s.rows.delete(id);s.deleted.set(id,uuid(value.requestId));return {ok:true,companyId:s.companyId,ownerId:s.ownerId,id,revision:2,deleted:true,duplicate:data.duplicate};
   }finally{if(state===s)s.mutating=false;}
  }
  async function read(context,value,check=()=>true){
   const s=ensure(context);assert(context,s,check);const id=uuid(value?.id);if(!id||value.revision!==1)throw fail('CLIENT_INVALID_INPUT');
   if(s.mutating)throw fail('BUSY');if(!s.loaded&&!s.rows.has(id))await load(context,check);assert(context,s,check);
   const row=s.rows.get(id),version=s.version;if(!row||row.revision!==value.revision)throw fail('CONFLICT');
   const blob=await options.request(context,{action:'read',id,revision:1},check);assert(context,s,check);
   if(s.version!==version||s.rows.get(id)!==row)throw fail('CONFLICT');
   if(!(blob instanceof root.Blob)||blob.type!==row.mimeType||blob.size!==row.size)throw fail('CLIENT_INVALID_IMAGE');
   let bytes;try{bytes=new Uint8Array(await blob.slice(0,16).arrayBuffer());}catch{assert(context,s,check);throw fail('CLIENT_INVALID_IMAGE');}
   assert(context,s,check);if(s.version!==version||s.rows.get(id)!==row)throw fail('CONFLICT');
   const valid=row.mimeType==='image/jpeg'?bytes[0]===255&&bytes[1]===216&&bytes[2]===255:row.mimeType==='image/png'?[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v):String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP';
   if(!valid)throw fail('CLIENT_INVALID_IMAGE');return blob;
  }
  return Object.freeze({load,upload:(context,value,check)=>mutate(context,'upload',value,check),remove:(context,value,check)=>mutate(context,'delete',value,check),read,reset});
 }
 return Object.freeze({create,record,MAX_BYTES,MAX_DOCUMENTS,TITLE_LIMIT,TYPES});
});
