'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const M=require('../assets/scanner-client.js');
const companyId='11111111-1111-4111-8111-111111111111',scanId='22222222-2222-4222-8222-222222222222',ownerId='33333333-3333-4333-8333-333333333333',requestId='44444444-4444-4444-8444-444444444444';
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a7HcAAAAASUVORK5CYII=','base64');
const row=()=>({id:scanId,revision:1,filename:'원본.png',mimeType:'image/png',size:PNG.length,createdAt:'2026-11-30T00:00:00Z',updatedAt:'2026-11-30T00:00:00Z'});
const target=()=>({id:scanId,revision:1,documentType:'registration',group:'registration',plate:'123가4567',dealerName:'가상 딜러',status:'ready',targetOwnerId:ownerId,carId:'car-1'});
const payload=()=>({id:scanId,revision:1,requestId,targetOwnerId:ownerId,carId:'car-1',documentType:'registration',plate:'123가4567'});
const hold=()=>{let resolve;const promise=new Promise(done=>resolve=done);return{promise,resolve};};
function fixture(){
 const f={live:true,calls:[],response:null,downloads:[],urls:[],readBlob:new Blob([PNG],{type:'image/png'})},context={key:'account/company/session',companyId},anchor={click(){f.downloads.push({download:this.download,href:this.href});},remove(){}};
 f.context=context;f.client=M.create({current:c=>f.live&&c===context,companyId:c=>c.companyId,document:{createElement:()=>anchor,body:{append(){}}},createURL:blob=>{f.urls.push(blob);return'blob:synthetic';},revokeURL(){},request:async(c,value,check)=>{f.calls.push({value,check});if(f.response)return f.response(value,check);if(value.action==='list')return{ok:true,companyId,items:[row()],nextCursor:null};if(value.action==='list-transfers')return{ok:true,companyId,items:[target()]};if(value.action==='transfer-document')return{ok:true,companyId,requestId:value.requestId,item:{...target(),status:'linked'},duplicate:false};if(value.action==='read')return f.readBlob;throw Error('unexpected action');}});f.load=()=>f.client.list(context);return f;
}
test('candidate queries contain only known scan identities and retain frozen typed metadata',async()=>{
 const f=fixture();await f.load();const result=await f.client.listTransfers(f.context,{items:[{id:scanId,revision:1}]});assert.deepEqual(f.calls.at(-1).value,{action:'list-transfers',items:[{id:scanId,revision:1}]});assert.deepEqual(result.items,[target()]);assert(Object.isFrozen(result.items));assert(Object.isFrozen(result.items[0]));assert(!JSON.stringify(result).includes('path'));f.client.reset();
});
test('candidate record fields and status/identity invariants fail closed',()=>{
 const malformed=[{extra:'private'},{id:ownerId+'x'},{revision:2},{documentType:'registration',group:'inspection1'},{plate:'123X4567'},{dealerName:'private\nname'},{dealerName:'x'.repeat(121)},{targetOwnerId:null},{carId:'private\npath'},{carId:''},{status:'auto-linked'},{status:'linked',targetOwnerId:null,carId:null},{status:'existing',plate:null},{status:'ready',dealerName:null}];
 for(const change of malformed)assert.throws(()=>M.transferRecord({...target(),...change}),e=>e.code==='SCANNER_INVALID_RESPONSE');
 for(const status of ['unmatched','ambiguous','review','not-applicable'])assert.equal(M.transferRecord({...target(),status,dealerName:null,targetOwnerId:null,carId:null}).status,status);
});
test('candidate envelopes reject foreign companies, missing, duplicate and unrelated scan rows',async()=>{
 for(const patch of [{companyId:ownerId},{items:[]},{items:[target(),target()]},{items:[{...target(),id:ownerId}]},{items:[{...target(),revision:2}]},{extra:'raw OCR'}]){const f=fixture();await f.load();f.response=()=>({ok:true,companyId,items:[target()],...patch});await assert.rejects(f.client.listTransfers(f.context,{items:[{id:scanId,revision:1}]}),e=>e.code==='SCANNER_INVALID_RESPONSE');f.client.reset();}
});
test('candidate inputs reject duplicates, unknown scans and oversized batches before requests',async()=>{
 const f=fixture();await f.load();const before=f.calls.length;for(const value of [{items:[{id:scanId,revision:1},{id:scanId,revision:1}]},{items:[{id:ownerId,revision:1}]},{items:Array.from({length:31},()=>({id:scanId,revision:1}))},{items:[{id:scanId,revision:2}]},{items:[],extra:true}])await assert.rejects(f.client.listTransfers(f.context,value),e=>['SCANNER_INVALID_INPUT','CONFLICT'].includes(e.code));assert.equal(f.calls.length,before);assert.deepEqual(await f.client.listTransfers(f.context,{items:[]}),{items:[]});f.client.reset();
});
test('explicit transfer binds the selected target, expected document and plate to a verified server acknowledgement',async()=>{
 const f=fixture();await f.load();const result=await f.client.transferDocument(f.context,payload());assert.deepEqual(f.calls.at(-1).value,{action:'transfer-document',...payload()});assert.equal(result.item.status,'linked');assert.equal(result.requestId,requestId);assert.equal(result.companyId,companyId);assert(Object.isFrozen(result.item));f.client.reset();
});
test('wrong target, scan, document, plate, request and company acknowledgements cannot mark a transfer complete',async()=>{
 const cases=[{requestId:ownerId},{companyId:ownerId},{duplicate:'yes'},{extra:'raw'},{item:{...target(),status:'ready'}},{item:{...target(),status:'linked',id:ownerId}},{item:{...target(),status:'linked',targetOwnerId:companyId}},{item:{...target(),status:'linked',carId:'other'}},{item:{...target(),status:'linked',documentType:'performance-1',group:'inspection1'}},{item:{...target(),status:'linked',plate:'234나5678'}}];
 for(const patch of cases){const f=fixture();await f.load();f.response=()=>({ok:true,companyId,requestId,item:{...target(),status:'linked'},duplicate:false,...patch});await assert.rejects(f.client.transferDocument(f.context,payload()),e=>e.code==='SCANNER_INVALID_RESPONSE'&&e.uncertain===true);f.client.reset();}
});
test('transfer inputs reject injected fields and incomplete expected guards before a mutation',async()=>{
 const f=fixture();await f.load();const before=f.calls.length;for(const patch of [{documentType:'performance-2'},{plate:'not a plate'},{targetOwnerId:null},{carId:'x\ny'},{requestId:'bad'},{filename:'injected.jpg'}])await assert.rejects(f.client.transferDocument(f.context,{...payload(),...patch}),e=>e.code==='SCANNER_INVALID_INPUT'&&e.uncertain===false);const missing=payload();delete missing.plate;await assert.rejects(f.client.transferDocument(f.context,missing),e=>e.code==='SCANNER_INVALID_INPUT');assert.equal(f.calls.length,before);f.client.reset();
});
test('context invalidation and duplicate mutation serialization suppress late transfer results',async()=>{
 const f=fixture(),gate=hold();await f.load();f.response=async()=>{await gate.promise;return{ok:true,companyId,requestId,item:{...target(),status:'linked'},duplicate:false};};const pending=f.client.transferDocument(f.context,payload());await assert.rejects(f.client.transferDocument(f.context,payload()),e=>e.code==='BUSY');f.live=false;gate.resolve();await assert.rejects(pending,e=>e.code==='SCANNER_CONTEXT_CHANGED');f.client.reset();
});
test('new canonical PNG download preserves bytes/MIME and uses the exact canonical name',async()=>{
 const f=fixture();await f.load();const filename='자동차등록증123가4567(스캔2026-11-30).png';assert.equal(await f.client.download(f.context,{id:scanId,revision:1},()=>true,{jpeg:false,filename}),true);assert.equal(f.urls[0],f.readBlob);assert.equal(f.urls[0].type,'image/png');assert.equal(f.downloads[0].download,filename);assert.deepEqual(Buffer.from(await f.urls[0].arrayBuffer()),PNG);f.client.reset();
});
test('raw presentation rejects a mismatching extension and cannot create a mislabeled download',async()=>{
 const f=fixture();await f.load();await assert.rejects(f.client.download(f.context,{id:scanId,revision:1},()=>true,{jpeg:false,filename:'wrong.jpg'}),e=>e.code==='SCANNER_INVALID_INPUT');assert.equal(f.urls.length,0);assert.equal(f.downloads.length,0);f.client.reset();
});
