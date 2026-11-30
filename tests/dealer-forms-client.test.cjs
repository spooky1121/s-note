'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {create,record,MAX_BYTES,MAX_DOCUMENTS}=require('../assets/dealer-forms-client.js');
const COMPANY='11111111-1111-4111-8111-111111111111',OWNER='22222222-2222-4222-8222-222222222222',ID='33333333-3333-4333-8333-333333333333',REQUEST='44444444-4444-4444-8444-444444444444',OTHER='55555555-5555-4555-8555-555555555555';
const context={key:'company/dealer/verified-session/view'},signature=Uint8Array.from([137,80,78,71,13,10,26,10,0]);
const png=new File([signature],'위임장.png',{type:'image/png'});
const row=(extra={})=>({id:ID,revision:1,title:'위임장',filename:png.name,mimeType:png.type,size:png.size,createdAt:'2026-11-30T01:00:00.123456+00:00',...extra});
const scope=extra=>({ok:true,companyId:COMPANY,ownerId:OWNER,...extra});
const listing=(documents=[])=>scope({documents});
const uploaded=(document=row(),duplicate=false)=>scope({document,duplicate});
const deleted=(duplicate=false)=>scope({id:ID,revision:2,deleted:true,duplicate});
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
function fixture(handler){let current=true;const calls=[],client=create({current:()=>current,companyId:()=>COMPANY,ownerId:()=>OWNER,request:(ctx,value,check)=>{calls.push(value);return handler(ctx,value,check);}});return {client,calls,invalidate:()=>{current=false;},restore:()=>{current=true;}};}
const input=(extra={})=>({requestId:REQUEST,title:'위임장',file:png,...extra});
test('metadata loads share a pending request, retry after failure, and never fetch images',async()=>{
 const pending=deferred(),f=fixture((_ctx,value)=>f.calls.length===1?pending.promise:Promise.resolve(listing([row()])));
 const a=f.client.load(context),b=f.client.load(context);assert.equal(a,b);pending.reject(Error('offline'));await assert.rejects(a,/offline/);
 const result=await f.client.load(context);assert.equal(result.complete,true);assert.equal(result.documents[0].id,ID);assert.deepEqual(f.calls.map(v=>v.action),['list','list']);
});
test('foreign owner/company, duplicate IDs and malformed or over-limit metadata fail closed',async()=>{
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
 for(const file of [new File(['svg'],'wrong.svg',{type:'image/svg+xml'}),new File([],'empty.png',{type:'image/png'}),new File([new Uint8Array(MAX_BYTES+1)],'large.png',{type:'image/png'})])await assert.rejects(f.client.upload(context,input({file})),{code:'CLIENT_INVALID_IMAGE'});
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
test('image bytes are read lazily for a known immutable row and returned without creating object URLs',async()=>{
 const f=fixture(async(_ctx,value)=>value.action==='list'?listing([row()]):png);await f.client.load(context);assert.equal(f.calls.length,1);
 const blob=await f.client.read(context,{id:ID,revision:1});assert.equal(blob,png);assert.deepEqual(f.calls[1],{action:'read',id:ID,revision:1});
 await assert.rejects(f.client.read(context,{id:OTHER,revision:1}),{code:'CONFLICT'});assert.equal(f.calls.length,2);
});
test('bad image magic, mismatched content type and size, and non-Blob responses are rejected',async()=>{
 const values=[new Blob([new Uint8Array(png.size)],{type:png.type}),new Blob([signature],{type:'image/jpeg'}),new Blob([signature,signature],{type:png.type}),{type:png.type,size:png.size}];
 for(const value of values){const f=fixture(async(_ctx,payload)=>payload.action==='list'?listing([row()]):value);await f.client.load(context);await assert.rejects(f.client.read(context,{id:ID,revision:1}),{code:'CLIENT_INVALID_IMAGE'});}
});
test('read bytes arriving after the same row is deleted cannot reach a preview',async()=>{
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
