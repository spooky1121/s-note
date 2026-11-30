'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {create,record,describeFile,TYPES,MAX_BYTES,MAX_DOCUMENTS}=require('../assets/dealer-forms-client.js');
const COMPANY='11111111-1111-4111-8111-111111111111',OWNER='22222222-2222-4222-8222-222222222222',ID='33333333-3333-4333-8333-333333333333',REQUEST='44444444-4444-4444-8444-444444444444',OTHER='55555555-5555-4555-8555-555555555555';
const context={key:'company/accountant/verified-session/view',role:'accountant',canManage:true},signature=Uint8Array.from([137,80,78,71,13,10,26,10,0]);
const png=new File([signature],'위임장.png',{type:'image/png'});
const row=(extra={})=>({id:ID,revision:1,title:'위임장',filename:png.name,mimeType:png.type,size:png.size,createdAt:'2026-11-30T01:00:00.123456+00:00',...extra});
const scope=extra=>({ok:true,companyId:COMPANY,ownerId:OWNER,...extra});
const listing=(documents=[])=>scope({documents});
const uploaded=(document=row(),duplicate=false)=>scope({document,duplicate});
const deleted=(duplicate=false)=>scope({id:ID,revision:2,deleted:true,duplicate});
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
function fixture(handler,{ownerId=OWNER,companyId=COMPANY}={}){let current=true;const calls=[],client=create({current:()=>current,companyId:()=>companyId,ownerId:()=>ownerId,request:(ctx,value,check)=>{calls.push(value);return handler(ctx,value,check);}});return {client,calls,invalidate:()=>{current=false;},restore:()=>{current=true;}};}
const input=(extra={})=>({requestId:REQUEST,title:'위임장',file:png,...extra});
test('metadata loads share a pending request, retry after failure, and never fetch files',async()=>{
 const pending=deferred(),f=fixture((_ctx,value)=>f.calls.length===1?pending.promise:Promise.resolve(listing([row()])));
 const a=f.client.load(context),b=f.client.load(context);assert.equal(a,b);pending.reject(Error('offline'));await assert.rejects(a,/offline/);
 const result=await f.client.load(context);assert.equal(result.complete,true);assert.equal(result.documents[0].id,ID);assert.deepEqual(f.calls.map(v=>v.action),['list','list']);
});
test('foreign viewer/company, duplicate IDs and malformed or over-limit metadata fail closed',async()=>{
 const invalid=[{...listing(),companyId:OTHER},{...listing(),ownerId:OTHER},listing([row(),row()]),listing([row({revision:2})]),listing([row({size:MAX_BYTES+1})]),listing([row({filename:'../private.png'})]),listing([row({title:' padded '})]),listing(Array(MAX_DOCUMENTS+1).fill(row()))];
 for(const value of invalid)await assert.rejects(fixture(async()=>value).client.load(context),{code:'CLIENT_INVALID_RESPONSE'});
 assert(Object.isFrozen(record(row({privatePath:'not-exposed'}))));assert.equal(record(row({privatePath:'not-exposed'})).privatePath,undefined);
});
test('upload uses the same named file and normalized title and accepts a checked duplicate acknowledgement',async()=>{
 const f=fixture(async(_ctx,value)=>{assert.deepEqual(Object.keys(value).sort(),['action','file','requestId','title']);assert.equal(value.file,png);assert.equal(value.title,'위임장');return uploaded(row(),f.calls.length>1);});
 const first=await f.client.upload(context,input({title:'  위임장  '})),second=await f.client.upload(context,input());assert.equal(first.document.id,ID);assert.equal(second.duplicate,true);assert.equal(first.document,second.document);
 for(const bad of [row({title:'다른 양식'}),row({filename:'another.png'}),row({size:png.size+1})])await assert.rejects(fixture(async()=>uploaded(bad)).client.upload(context,input()),{code:'CLIENT_INVALID_RESPONSE'});
});
test('invalid uploads and filenames never reach the request bridge',async()=>{
 const f=fixture(async()=>{throw Error('unexpected request');});
 for(const file of [new File(['svg'],'wrong.svg',{type:'image/svg+xml'}),new File([],'empty.png',{type:'image/png'}),new File([new Uint8Array(MAX_BYTES+1)],'large.png',{type:'image/png'})])await assert.rejects(f.client.upload(context,input({file})),{code:'CLIENT_INVALID_FILE'});
 for(const value of [input({title:'x'.repeat(121)}),input({title:'\n'}),input({file:new File([signature],'../private.png',{type:'image/png'})}),input({requestId:'other-user-controlled-id'}),input({file:new Blob([signature],{type:'image/png'})})])await assert.rejects(f.client.upload(context,value),{code:'CLIENT_INVALID_INPUT'});
 assert.equal(f.calls.length,0);
});
test('only one mutation runs at a time and list/read cannot race through it',async()=>{
 const pending=deferred(),f=fixture(async(_ctx,value)=>value.action==='list'?listing([row()]):pending.promise);await f.client.load(context);
 const first=f.client.upload(context,input());await assert.rejects(f.client.upload(context,input()),{code:'BUSY'});await assert.rejects(f.client.load(context),{code:'BUSY'});await assert.rejects(f.client.read(context,{id:ID,revision:1}),{code:'BUSY'});
 pending.resolve(uploaded());await first;assert.deepEqual(f.calls.map(v=>v.action),['list','upload']);
});
test('an older list cannot overwrite an acknowledged upload and a new list does not reuse it',async()=>{
 const pending=deferred();let lists=0;const f=fixture(async(_ctx,value)=>value.action==='upload'?uploaded():++lists===1?pending.promise:listing([row()]));
 const old=f.client.load(context);await f.client.upload(context,input());const fresh=await f.client.load(context);assert.equal(fresh.documents.length,1);
 pending.resolve(listing());await assert.rejects(old,{code:'CLIENT_CONTEXT_CHANGED'});assert.equal(lists,2);
});
test('deletion acknowledgements are scoped and idempotent; a later upload acknowledgement cannot resurrect the file',async()=>{
 const f=fixture(async(_ctx,value)=>value.action==='list'?listing([row()]):value.action==='delete'?deleted(f.calls.filter(v=>v.action==='delete').length>1):uploaded(row(),true));await f.client.load(context);
 const value={id:ID,revision:1,requestId:REQUEST};assert.equal((await f.client.remove(context,value)).deleted,true);assert.equal((await f.client.remove(context,value)).duplicate,true);
 await assert.rejects(f.client.read(context,{id:ID,revision:1}),{code:'CONFLICT'});await assert.rejects(f.client.upload(context,input()),{code:'CONFLICT'});
 const bad=fixture(async(_ctx,v)=>v.action==='list'?listing([row()]):{...deleted(),id:OTHER});await bad.client.load(context);await assert.rejects(bad.client.remove(context,value),{code:'CLIENT_INVALID_RESPONSE'});
});
test('file bytes are read lazily for a known immutable row and returned without creating object URLs',async()=>{
 const f=fixture(async(_ctx,value)=>value.action==='list'?listing([row()]):png);await f.client.load(context);assert.equal(f.calls.length,1);
 const blob=await f.client.read(context,{id:ID,revision:1});assert.equal(blob,png);assert.deepEqual(f.calls[1],{action:'read',id:ID,revision:1});
 await assert.rejects(f.client.read(context,{id:OTHER,revision:1}),{code:'CONFLICT'});assert.equal(f.calls.length,2);
});
test('bad image magic, mismatched content type and size, and non-Blob responses are rejected',async()=>{
 const values=[new Blob([new Uint8Array(png.size)],{type:png.type}),new Blob([signature],{type:'image/jpeg'}),new Blob([signature,signature],{type:png.type}),{type:png.type,size:png.size}];
 for(const value of values){const f=fixture(async(_ctx,payload)=>payload.action==='list'?listing([row()]):value);await f.client.load(context);await assert.rejects(f.client.read(context,{id:ID,revision:1}),{code:'CLIENT_INVALID_FILE'});}
});
test('read bytes arriving after the same row is deleted cannot reach a reader',async()=>{
 const pending=deferred(),f=fixture(async(_ctx,value)=>value.action==='list'?listing([row()]):value.action==='read'?pending.promise:deleted());await f.client.load(context);
 const old=f.client.read(context,{id:ID,revision:1});await f.client.remove(context,{id:ID,revision:1,requestId:REQUEST});pending.resolve(png);await assert.rejects(old,{code:'CONFLICT'});
});
test('reset and account invalidation discard earlier metadata and mutation responses',async()=>{
 for(const method of ['list','upload']){const pending=deferred(),f=fixture(()=>pending.promise),old=method==='list'?f.client.load(context):f.client.upload(context,input());f.invalidate();pending.resolve(method==='list'?listing([row()]):uploaded());await assert.rejects(old,{code:'CLIENT_CONTEXT_CHANGED'});}
 const pending=deferred(),f=fixture(()=>pending.promise),old=f.client.load(context);f.client.reset();pending.resolve(listing([row()]));await assert.rejects(old,{code:'CLIENT_CONTEXT_CHANGED'});
});
test('per-action UI guards are checked before and after asynchronous image reads',async()=>{
 let current=true;const pending=deferred(),f=fixture(async(_ctx,value)=>value.action==='list'?listing([row()]):pending.promise);await f.client.load(context);
 await assert.rejects(f.client.upload(context,input(),()=>false),{code:'CLIENT_CONTEXT_CHANGED'});assert.equal(f.calls.length,1);
 const read=f.client.read(context,{id:ID,revision:1},()=>current);current=false;pending.resolve(png);await assert.rejects(read,{code:'CLIENT_CONTEXT_CHANGED'});
});
const ole=Uint8Array.from([208,207,17,224,161,177,26,225,0]),zip=Uint8Array.from([80,75,3,4,0]),pdf=Uint8Array.from([37,80,68,70,45,49,46,55]);
const bytesFor=mime=>mime==='image/jpeg'?Uint8Array.from([255,216,255,0]):mime==='image/png'?signature:mime==='image/webp'?Uint8Array.from([82,73,70,70,4,0,0,0,87,69,66,80]):mime==='application/pdf'?pdf:['hwp','doc','xls','ppt'].includes(TYPES[mime])?ole:zip;
test('all supported formats describe canonically, retain original files and validate read signatures',async()=>{
 assert.equal(Object.keys(TYPES).length,12);
 for(const [mime,ext]of Object.entries(TYPES)){
  const file=new File([bytesFor(mime)],'shared.'+ext,{type:mime}),expected={mimeType:mime,extension:ext,mediaKind:mime.startsWith('image/')?'image':mime==='application/pdf'?'pdf':'document'};
  assert.deepEqual(describeFile(file),expected);
  const document=row({filename:file.name,mimeType:mime,size:file.size});
  const f=fixture(async(_ctx,value)=>{if(value.action==='upload'){assert.equal(value.file,file);return uploaded(document);}if(value.action==='read')return file;return listing([document]);});
  assert.equal((await f.client.upload(context,input({file}))).document.mimeType,mime);assert.equal(await f.client.read(context,{id:ID,revision:1}),file);
 }
 const jpeg=new File([bytesFor('image/jpeg')],'shared.JPEG',{type:'image/jpeg'});assert.equal(describeFile(jpeg).extension,'jpg');
});
test('empty and generic MIME types and approved container aliases become canonical only after signature validation',async()=>{
 const cases=[['doc','application/x-ole-storage',ole,'application/msword'],['xls','application/vnd.ms-office',ole,'application/vnd.ms-excel'],['ppt','application/x-cfb',ole,'application/vnd.ms-powerpoint'],['pdf','',pdf,'application/pdf'],['doc','application/octet-stream',ole,'application/msword'],['docx','application/zip',zip,'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],['xlsx','application/x-zip-compressed',zip,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],['hwp','application/haansofthwp',ole,'application/x-hwp'],['hwp','application/vnd.hancom.hwp',ole,'application/x-hwp'],['hwp','application/hwp',ole,'application/x-hwp'],['hwpx','application/hwp+zip',zip,'application/vnd.hancom.hwpx'],['hwpx','application/haansofthwpx',zip,'application/vnd.hancom.hwpx']];
 for(const [ext,mime,bytes,canonical]of cases){
  const file=new File([bytes],'shared.'+ext,{type:mime}),document=row({filename:file.name,mimeType:canonical,size:file.size});assert.equal(describeFile(file).mimeType,canonical);
  const f=fixture(async(_ctx,value)=>{assert.equal(value.file,file);return uploaded(document);});assert.equal((await f.client.upload(context,input({file}))).document.mimeType,canonical);assert.equal(f.calls.length,1);
 }
});
test('filename, declared format and file bytes must agree before an upload is sent',async()=>{
 const f=fixture(async()=>{throw Error('unexpected request');});
 for(const file of [new File([zip],'sample.pdf',{type:'application/zip'}),new File([ole],'sample.doc',{type:'application/pdf'}),new File([zip],'sample.docm',{type:'application/octet-stream'}),new File([signature],'sample.png',{type:'application/zip'}),new File([signature],'sample.constructor',{type:''}),new File([zip],'sample.docx',{type:'application/x-cfb'})])assert.throws(()=>describeFile(file),{code:'CLIENT_INVALID_FILE'});
 for(const file of [new File([signature],'sample.pdf',{type:''}),new File([ole],'sample.docx',{type:'application/octet-stream'}),new File([zip],'sample.hwp',{type:'application/x-hwp'}),new File([pdf],'sample.png',{type:'image/png'})])await assert.rejects(f.client.upload(context,input({file})),{code:'CLIENT_INVALID_FILE'});
 assert.equal(f.calls.length,0);
 for(const document of [row({filename:'private.pdf'}),row({filename:'private.docx',mimeType:'application/vnd.ms-excel'}),row({filename:'private.exe',mimeType:'application/pdf'})])assert.throws(()=>record(document),{code:'CLIENT_INVALID_RESPONSE'});
});
test('dealer, administrator and accountant viewers read the same company forms with their own response envelope',async()=>{
 for(const role of ['dealer','admin','accountant']){
  const ctx={...context,key:'company/'+role,role,canManage:role==='accountant'},viewer=role==='dealer'?OTHER:OWNER;
  const f=fixture(async(_ctx,value)=>value.action==='list'?{...listing([row()]),ownerId:viewer}:png,{ownerId:viewer});
  assert.equal((await f.client.load(ctx)).documents[0].id,ID);assert.equal(await f.client.read(ctx,{id:ID,revision:1}),png);
  if(role!=='accountant'){await assert.rejects(f.client.upload(ctx,input()),{code:'FORBIDDEN'});await assert.rejects(f.client.remove(ctx,{id:ID,revision:1,requestId:REQUEST}),{code:'FORBIDDEN'});assert.deepEqual(f.calls.map(v=>v.action),['list','read']);}
 }
});
test('management capability is strict and is rechecked after reading upload bytes',async()=>{
 for(const canManage of [false,undefined,'true',1]){const f=fixture(async()=>{throw Error('unexpected request');}),ctx={...context,canManage};await assert.rejects(f.client.upload(ctx,input()),{code:'FORBIDDEN'});assert.equal(f.calls.length,0);}
 const pending=deferred(),file=new File([signature],png.name,{type:png.type});Object.defineProperty(file,'slice',{value:()=>({arrayBuffer:()=>pending.promise})});
 const f=fixture(async()=>{throw Error('unexpected request');}),ctx={...context};const upload=f.client.upload(ctx,input({file}));ctx.canManage=false;pending.resolve(signature.buffer);await assert.rejects(upload,{code:'FORBIDDEN'});assert.equal(f.calls.length,0);
});
test('a same-key capability loss before an upload or delete response cannot change local metadata',async()=>{
 for(const action of ['upload','delete']){
  const pending=deferred(),entered=deferred(),ctx={...context};
  const f=fixture(async(_ctx,value)=>{if(value.action==='list')return listing(action==='delete'?[row()]:[]);if(value.action==='read')return png;entered.resolve();return pending.promise;});
  await f.client.load(ctx);const work=action==='upload'?f.client.upload(ctx,input()):f.client.remove(ctx,{id:ID,revision:1,requestId:REQUEST});await entered.promise;ctx.canManage=false;pending.resolve(action==='upload'?uploaded():deleted());await assert.rejects(work,{code:'FORBIDDEN'});
  // Reads remain allowed for the same company; neither stale ACK may alter the last acknowledged snapshot.
  if(action==='delete')assert.equal(await f.client.read(ctx,{id:ID,revision:1}),png);else await assert.rejects(f.client.read(ctx,{id:ID,revision:1}),{code:'CONFLICT'});
 }
});

test('JPG/scanner MIME aliases and Windows JPEG extensions preserve the exact submitted file',async()=>{
 const cases=[['image/jpg','camera.JPG','image/jpeg'],['image/pjpeg','scan.jfif','image/jpeg'],['image/x-jpeg','scan.jpe','image/jpeg'],['image/x-png','scan.png','image/png'],['image/x-webp','scan.webp','image/webp']];
 for(const[type,name,mime]of cases){const file=new File([bytesFor(mime)],name,{type});assert.equal(describeFile(file).mimeType,mime);assert.equal(describeFile(file).extension,TYPES[mime]);const f=fixture(async(_ctx,value)=>{assert.equal(value.file,file);return uploaded(row({filename:name,mimeType:mime,size:file.size}));});assert.equal((await f.client.upload(context,input({file}))).document.mimeType,mime);assert.equal(f.calls.length,1);}
});
