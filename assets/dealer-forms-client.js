/* Company-shared form metadata; original files are requested only on demand. */
(function(root,factory){'use strict';const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;else root.SnoteDealerFormsClient=api;})(typeof window==='object'?window:globalThis,function(root){
 'use strict';
 const TYPES=Object.freeze({'image/jpeg':'jpg','image/png':'png','image/webp':'webp','application/pdf':'pdf','application/x-hwp':'hwp','application/vnd.hancom.hwpx':'hwpx','application/msword':'doc','application/vnd.openxmlformats-officedocument.wordprocessingml.document':'docx','application/vnd.ms-excel':'xls','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'xlsx','application/vnd.ms-powerpoint':'ppt','application/vnd.openxmlformats-officedocument.presentationml.presentation':'pptx'}),MAX_BYTES=5*1024*1024,MAX_DOCUMENTS=100,TITLE_LIMIT=120,UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
 const EXTENSIONS=Object.freeze(Object.fromEntries([...Object.entries(TYPES).map(([mime,ext])=>[ext,mime]),['jpeg','image/jpeg'],['jpe','image/jpeg'],['jfif','image/jpeg']])),ZIP_TYPES=new Set(['docx','xlsx','pptx','hwpx']),OLE_TYPES=new Set(['doc','xls','ppt','hwp']);
 const ALIASES=Object.freeze({'image/jpg':'image/jpeg','image/pjpeg':'image/jpeg','image/x-jpeg':'image/jpeg','image/x-png':'image/png','image/x-webp':'image/webp','application/haansofthwp':'application/x-hwp','application/vnd.hancom.hwp':'application/x-hwp','application/hwp':'application/x-hwp','application/hwp+zip':'application/vnd.hancom.hwpx','application/haansofthwpx':'application/vnd.hancom.hwpx'});
 const fail=code=>Object.assign(Error(code),{code});
 const uuid=value=>typeof value==='string'&&UUID.test(value)?value.toLowerCase():null;
 const text=(value,max,filename=false)=>typeof value==='string'&&!!value.trim()&&Array.from(value).length<=max&&!(filename?/[\\/\u0000-\u001f\u007f]/:/[\u0000-\u001f\u007f]/).test(value);
 const extension=name=>typeof name==='string'?name.match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase()||null:null;
 function describeFile(file){
  if(!text(file?.name,180,true))throw fail('CLIENT_INVALID_INPUT');
  const ext=extension(file.name),mimeType=Object.hasOwn(EXTENSIONS,ext)?EXTENSIONS[ext]:null,rawType=typeof file.type==='string'?file.type.trim().toLowerCase():file.type,declared=Object.hasOwn(ALIASES,rawType)?ALIASES[rawType]:rawType;
  if(!(file instanceof root.Blob)||!mimeType||file.size<1||file.size>MAX_BYTES||!(declared===mimeType||declared===''||declared==='application/octet-stream'||(['application/zip','application/x-zip-compressed'].includes(declared)&&ZIP_TYPES.has(ext))||(['application/x-ole-storage','application/vnd.ms-office','application/x-cfb'].includes(declared)&&OLE_TYPES.has(ext))))throw fail('CLIENT_INVALID_FILE');
  return Object.freeze({mimeType,extension:TYPES[mimeType],mediaKind:mimeType.startsWith('image/')?'image':mimeType==='application/pdf'?'pdf':'document'});
 }
 function signature(bytes,mime){
  const starts=prefix=>prefix.every((value,i)=>bytes[i]===value);
  if(mime==='image/jpeg')return starts([255,216,255]);
  if(mime==='image/png')return starts([137,80,78,71,13,10,26,10]);
  if(mime==='image/webp')return starts([82,73,70,70])&&[87,69,66,80].every((value,i)=>bytes[i+8]===value);
  if(mime==='application/pdf')return starts([37,80,68,70,45]);
  return ZIP_TYPES.has(TYPES[mime])?starts([80,75,3,4]):starts([208,207,17,224,161,177,26,225]);
 }
 function record(raw){
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||!uuid(raw.id)||raw.revision!==1||!text(raw.title,TITLE_LIMIT)||raw.title!==raw.title.trim()||!text(raw.filename,180,true)||!Object.hasOwn(TYPES,raw.mimeType)||EXTENSIONS[extension(raw.filename)]!==raw.mimeType||!Number.isSafeInteger(raw.size)||raw.size<1||raw.size>MAX_BYTES||typeof raw.createdAt!=='string'||raw.createdAt.length>40||!/^\d{4}-\d{2}-\d{2}T/.test(raw.createdAt)||!Number.isFinite(Date.parse(raw.createdAt)))throw fail('CLIENT_INVALID_RESPONSE');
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
  function assertManage(context,s,check){assert(context,s,check);if(context.canManage!==true)throw fail('FORBIDDEN');}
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
   const s=ensure(context);assertManage(context,s,check);
   if(!value||!uuid(value.requestId))throw fail('CLIENT_INVALID_INPUT');
   let title,id,description;
   if(action==='upload'){
    title=typeof value.title==='string'?value.title.trim():'';
    if(!text(title,TITLE_LIMIT))throw fail('CLIENT_INVALID_INPUT');description=describeFile(value.file);
   }else{
    id=uuid(value.id);if(!id||value.revision!==1)throw fail('CLIENT_INVALID_INPUT');
    if(!s.rows.has(id)&&s.deleted.get(id)!==uuid(value.requestId))throw fail('CONFLICT');
   }
   if(s.mutating)throw fail('BUSY');s.mutating=true;s.version++;s.pending=null;
   try{
    if(action==='upload'){
     let bytes;try{bytes=new Uint8Array(await value.file.slice(0,16).arrayBuffer());}catch{assertManage(context,s,check);throw fail('CLIENT_INVALID_FILE');}
     assertManage(context,s,check);if(!signature(bytes,description.mimeType))throw fail('CLIENT_INVALID_FILE');
    }
    assertManage(context,s,check);
    const payload=action==='upload'?{action,requestId:uuid(value.requestId),title,file:value.file}:{action,id,revision:1,requestId:uuid(value.requestId)};
    const raw=await options.request(context,payload,check);assertManage(context,s,check);const data=envelope(s,raw);if(typeof data.duplicate!=='boolean')throw fail('CLIENT_INVALID_RESPONSE');
    if(action==='upload'){
     const row=record(data.document);if(row.title!==title||row.filename!==value.file.name||row.mimeType!==description.mimeType||row.size!==value.file.size)throw fail('CLIENT_INVALID_RESPONSE');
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
   if(!(blob instanceof root.Blob)||blob.type!==row.mimeType||blob.size!==row.size)throw fail('CLIENT_INVALID_FILE');
   let bytes;try{bytes=new Uint8Array(await blob.slice(0,16).arrayBuffer());}catch{assert(context,s,check);throw fail('CLIENT_INVALID_FILE');}
   assert(context,s,check);if(s.version!==version||s.rows.get(id)!==row)throw fail('CONFLICT');
   if(!signature(bytes,row.mimeType))throw fail('CLIENT_INVALID_FILE');return blob;
  }
  return Object.freeze({load,upload:(context,value,check)=>mutate(context,'upload',value,check),remove:(context,value,check)=>mutate(context,'delete',value,check),read,reset});
 }
 return Object.freeze({create,record,describeFile,MAX_BYTES,MAX_DOCUMENTS,TITLE_LIMIT,TYPES});
});
