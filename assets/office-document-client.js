/* Company-scoped operating documents. Bytes remain private and are read only on demand. */
(function(root,factory){'use strict';const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;else root.SnoteOfficeDocumentClient=api;})(typeof window==='object'?window:globalThis,function(root){
 'use strict';
 const KINDS=Object.freeze(['businessRegistration','vehicleBusinessRegistration','shareholders','corporatePassbook','representativeId']);
 const TYPES=Object.freeze({'image/jpeg':'jpg','image/png':'png','image/webp':'webp','application/pdf':'pdf','application/x-hwp':'hwp','application/vnd.hancom.hwpx':'hwpx','application/msword':'doc','application/vnd.openxmlformats-officedocument.wordprocessingml.document':'docx','application/vnd.ms-excel':'xls','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'xlsx','application/vnd.ms-powerpoint':'ppt','application/vnd.openxmlformats-officedocument.presentationml.presentation':'pptx'}),MAX=5*1024*1024,UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
 const EXTENSIONS=Object.freeze(Object.fromEntries([...Object.entries(TYPES).map(([mime,ext])=>[ext,mime]),['jpeg','image/jpeg'],['jpe','image/jpeg'],['jfif','image/jpeg']])),ZIP_TYPES=new Set(['docx','xlsx','pptx','hwpx']),OLE_TYPES=new Set(['doc','xls','ppt','hwp']);
 const ALIASES=Object.freeze({'image/jpg':'image/jpeg','image/pjpeg':'image/jpeg','image/x-jpeg':'image/jpeg','image/x-png':'image/png','image/x-webp':'image/webp','application/haansofthwp':'application/x-hwp','application/vnd.hancom.hwp':'application/x-hwp','application/hwp':'application/x-hwp','application/hwp+zip':'application/vnd.hancom.hwpx','application/haansofthwpx':'application/vnd.hancom.hwpx'});
 const fail=code=>Object.assign(Error(code),{code});
 function describeFile(file){
  if(!file||typeof file.name!=='string'||!file.name.trim()||Array.from(file.name).length>180||/[\\/\u0000-\u001f\u007f]/.test(file.name)||typeof file.type!=='string'||!Number.isSafeInteger(file.size)||file.size<1)throw fail('OFFICE_FILE_INVALID');if(file.size>MAX)throw fail('OFFICE_FILE_TOO_LARGE');
  const ext=file.name.match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase(),mimeType=Object.hasOwn(EXTENSIONS,ext)?EXTENSIONS[ext]:null,raw=file.type.trim().toLowerCase(),declared=Object.hasOwn(ALIASES,raw)?ALIASES[raw]:raw;
  if(!mimeType||!(declared===mimeType||declared===''||declared==='application/octet-stream'||(['application/zip','application/x-zip-compressed'].includes(declared)&&ZIP_TYPES.has(ext))||(['application/x-ole-storage','application/vnd.ms-office','application/x-cfb'].includes(declared)&&OLE_TYPES.has(ext))))throw fail('OFFICE_FILE_INVALID');return Object.freeze({mimeType,extension:TYPES[mimeType]});
 }
 function signature(bytes,mime){const starts=prefix=>prefix.every((value,i)=>bytes[i]===value);if(mime==='image/jpeg')return starts([255,216,255]);if(mime==='image/png')return starts([137,80,78,71,13,10,26,10]);if(mime==='image/webp')return starts([82,73,70,70])&&[87,69,66,80].every((value,i)=>bytes[i+8]===value);if(mime==='application/pdf')return starts([37,80,68,70,45]);return ZIP_TYPES.has(TYPES[mime])?starts([80,75,3,4]):starts([208,207,17,224,161,177,26,225]);}
 function record(raw){
  if(!raw||!KINDS.includes(raw.kind)||!Number.isSafeInteger(raw.revision)||raw.revision<0||raw.revision>2147483647||!['missing','ready'].includes(raw.status))throw fail('OFFICE_INVALID_RESPONSE');
  const missing=raw.status==='missing';
  if(missing?raw.fileId!==null:!UUID.test(raw.fileId||''))throw fail('OFFICE_INVALID_RESPONSE');
  if(!missing&&(raw.revision<1||!Object.hasOwn(TYPES,raw.mimeType)||!Number.isSafeInteger(raw.size)||raw.size<1||raw.size>MAX||typeof raw.filename!=='string'||!raw.filename.trim()||Array.from(raw.filename).length>180||/[\\/\u0000-\u001f\u007f]/.test(raw.filename)||typeof raw.updatedAt!=='string'||!Number.isFinite(Date.parse(raw.updatedAt))))throw fail('OFFICE_INVALID_RESPONSE');
  if(missing&&raw.updatedAt!==null&&(typeof raw.updatedAt!=='string'||!Number.isFinite(Date.parse(raw.updatedAt))))throw fail('OFFICE_INVALID_RESPONSE');
  return Object.freeze({kind:raw.kind,revision:raw.revision,status:raw.status,fileId:raw.fileId,filename:missing?'':raw.filename,mimeType:missing?null:raw.mimeType,size:missing?0:raw.size,updatedAt:raw.updatedAt??null,canUpload:true});
 }
 function create(options={}){
  let state=null,preview=null;
  const guard=(context,check=()=>true)=>{try{return options.current(context)===true&&check()===true;}catch{return false;}};
  function closePreview(){const old=preview;preview=null;if(old?.url){options.closeViewer?.(old.url);(options.revokeURL||root.URL.revokeObjectURL.bind(root.URL))(old.url);}}
  function reset(){closePreview();state=null;}
  function ensure(context){if(!guard(context)){reset();throw fail('OFFICE_CONTEXT_CHANGED');}if(state?.key!==context.key){reset();state={key:context.key,rows:new Map(),pending:null,version:0,mutating:false};}return state;}
  function assert(context,s,check){if(state!==s||!guard(context,check))throw fail('OFFICE_CONTEXT_CHANGED');}
  function envelope(context,data){if(!data||data.ok!==true||data.companyId!==options.companyId(context))throw fail('OFFICE_INVALID_RESPONSE');return data;}
  function load(context){
   const s=ensure(context);if(s.mutating)return Promise.reject(fail('OFFICE_BUSY'));if(s.pending)return s.pending;const version=s.version;
   const task=(async()=>{const data=envelope(context,await options.request(context,{action:'list'}));assert(context,s);
    if(!Array.isArray(data.documents)||data.documents.length!==KINDS.length)throw fail('OFFICE_INVALID_RESPONSE');
    const rows=data.documents.map(record);if(new Set(rows.map(row=>row.kind)).size!==KINDS.length)throw fail('OFFICE_INVALID_RESPONSE');
    if(s.version!==version)throw fail('OFFICE_CONTEXT_CHANGED');closePreview();s.rows=new Map(rows.map(row=>[row.kind,row]));return {complete:true,documents:rows};
   })().finally(()=>{if(state===s&&s.pending===task)s.pending=null;});s.pending=task;return task;
  }
  async function mutate(context,action,value,check=()=>true){
   const s=ensure(context);assert(context,s,check);
   if(!value||!KINDS.includes(value.kind)||!UUID.test(value.requestId||'')||!Number.isSafeInteger(value.expectedRevision)||value.expectedRevision<0||value.expectedRevision>=2147483647)throw fail('OFFICE_INVALID_INPUT');
   let description;if(action==='upload'){if(!(value.file instanceof root.Blob))throw fail('OFFICE_FILE_INVALID');description=describeFile(value.file);}
   if(action==='delete'&&!UUID.test(value.fileId||''))throw fail('OFFICE_INVALID_INPUT');
   if(s.mutating)throw fail('OFFICE_BUSY');s.mutating=true;s.version++;closePreview();
   try{
    if(action==='upload'){let bytes;try{bytes=new Uint8Array(await value.file.slice(0,16).arrayBuffer());}catch{assert(context,s,check);throw fail('OFFICE_FILE_INVALID');}assert(context,s,check);if(!signature(bytes,description.mimeType))throw fail('OFFICE_FILE_INVALID');}
    const data=envelope(context,await options.request(context,{action,...value},check));assert(context,s,check);const row=record(data.document);
    if(row.kind!==value.kind||row.revision!==value.expectedRevision+1||(action==='delete'?row.status!=='missing':row.status!=='ready')||typeof data.duplicate!=='boolean')throw fail('OFFICE_INVALID_RESPONSE');
    const known=s.rows.get(row.kind);if(known&&(known.revision>row.revision||known.revision===row.revision&&(known.fileId!==row.fileId||known.status!==row.status)))throw fail('CONFLICT');
    s.rows.set(row.kind,row);return {ok:true,companyId:data.companyId,document:row,duplicate:data.duplicate};
   }finally{if(state===s)s.mutating=false;}
  }
  async function open(context,kind,origin,check=()=>true){
   const s=ensure(context);if(!KINDS.includes(kind))return false;
   if(!s.rows.size)await load(context);assert(context,s,check);const row=s.rows.get(kind);if(row?.status!=='ready')return false;
   closePreview();const lease={url:null};preview=lease;
   try{
    const blob=await options.request(context,{action:'read',kind,fileId:row.fileId,revision:row.revision},check);assert(context,s,check);
    if(preview!==lease||s.rows.get(kind)!==row||!(blob instanceof root.Blob)||blob.type!==row.mimeType||blob.size!==row.size)throw fail('OFFICE_INVALID_IMAGE');
    const bytes=new Uint8Array(await blob.slice(0,16).arrayBuffer());assert(context,s,check);
    if(!signature(bytes,row.mimeType)||preview!==lease)throw fail('OFFICE_FILE_INVALID');
    lease.url=(options.createURL||root.URL.createObjectURL.bind(root.URL))(blob);
    const current=()=>preview===lease&&state===s&&guard(context,check)&&s.rows.get(kind)===row;
    const download=()=>{if(!current())return false;const a=root.document.createElement('a');a.href=lease.url;let filename=row.filename.replace(/[\\/\u0000-\u001f\u007f]/g,'_').trim()||'운영서류';const ext=filename.match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase();if(EXTENSIONS[ext]!==row.mimeType)filename+='.'+TYPES[row.mimeType];a.download=filename;root.document.body.append(a);a.click();a.remove();return true;};
    if(!row.mimeType.startsWith('image/')){const downloaded=typeof options.downloadFile==='function'?await options.downloadFile({url:lease.url,filename:row.filename,mimeType:row.mimeType,isCurrent:current,download}):download();if(!downloaded||!current()){if(preview===lease)closePreview();return false;}return true;}
    const opened=await options.openViewer({src:lease.url,origin,isCurrent:current,download,alt:'운영서류 확대'});
    if(!opened||!current()){if(preview===lease)closePreview();return false;}return true;
   }catch(error){if(preview===lease)closePreview();throw error;}
  }
  return Object.freeze({load,upload:(context,value,check)=>mutate(context,'upload',value,check),remove:(context,value,check)=>mutate(context,'delete',value,check),open,reset});
 }
 return Object.freeze({create,record,describeFile,TYPES,KINDS,MAX_BYTES:MAX});
});
