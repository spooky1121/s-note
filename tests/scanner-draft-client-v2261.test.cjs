const test=require('node:test');
const assert=require('node:assert/strict');
const {createHash,webcrypto}=require('node:crypto');
const {create}=require('../assets/scanner-draft-client.js');

const id='22222222-2222-4222-8222-222222222222',companyId='11111111-1111-4111-8111-111111111111',userId='33333333-3333-4333-8333-333333333333';
const context=Object.freeze({key:'current-accountant/company/login',companyId,userId});
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a7HcAAAAASUVORK5CYII=','base64');
const file=()=>new File([PNG],'스캔 원본.png',{type:'image/png'});
const baseAnalysis=()=>({documentType:'registration',label:'자동차 등록증',rotation:0,orientation:'portrait',needsReview:false,plate:null,plateNeedsReview:true,plateStatus:'pending'});
const ready=()=>({...baseAnalysis(),plate:'123가4567',plateNeedsReview:false,plateStatus:'ready'});
const failure=code=>Object.assign(Error('private upstream details'),{code});
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
function fixture(options={}){
 let live=true,ui=true,clock=Date.now();const calls=[],original=options.file||file(),scope=options.context||context;
 const source={sha256:createHash('sha256').update(options.bytes||PNG).digest('hex'),width:1,height:1,mimeType:original.type};
 const envelope=(analysis=baseAnalysis(),patch={})=>({ok:true,requestId:id,source:{...source},analysis,proof:'opaque.signature',expiresAt:new Date(clock+30*60*1000).toISOString(),...patch});
 const ack=(patch={})=>({ok:true,companyId,item:{id:'44444444-4444-4444-8444-444444444444',revision:1,filename:original.name,mimeType:original.type,size:original.size,createdAt:new Date(clock).toISOString(),updatedAt:new Date(clock).toISOString()},duplicate:false,linkage:{status:'linked',group:'registration'},...patch});
 const bridge={current:c=>live&&c===scope,draft:async(c,v,check)=>{calls.push({kind:'draft',value:v,context:c,check});return options.draft?options.draft(v,c,check):envelope(v.phase==='registration'?ready():baseAnalysis());},saveDraft:async(c,v,check)=>{calls.push({kind:'saveDraft',value:v,context:c,check});return options.saveDraft?options.saveDraft(v,c,check):ack();},upload:async(c,v,check)=>{calls.push({kind:'upload',value:v,context:c,check});const response=ack();delete response.linkage;return options.upload?options.upload(v,c,check):response;}};
 const image={header:async(f,rotation,check)=>{calls.push({kind:'header',file:f,rotation,check});return options.header?options.header(f,rotation,check):new Blob(['derived header'],{type:'image/jpeg'});}};
 const crypto=options.crypto||webcrypto,client=create({bridge,image,crypto,now:()=>clock,...(options.analysis?{analysis:options.analysis}:{})});
 return {client,bridge,image,calls,source,envelope,ack,file:original,context:scope,check:()=>ui,analyze:result=>client.analyze(scope,{id,file:original,...(result!==undefined?{result}:{})},()=>ui),save:result=>client.save(scope,{id,file:original,result},()=>ui),invalidate:()=>{live=false;},hide:()=>{ui=false;},advance:ms=>{clock+=ms;}};
}

test('original is analyzed without saving and registration uses only its derived upper crop',async()=>{
 const f=fixture(),result=await f.analyze();assert.deepEqual(f.calls.map(c=>c.kind),['draft','header','draft']);assert.equal(f.calls[0].value.phase,'analyze');assert.equal(f.calls[0].value.file,f.file);assert.equal(f.calls[1].file,f.file);assert.equal(f.calls[2].value.phase,'registration');assert.equal(f.calls[2].value.proof,'opaque.signature');assert.equal(f.calls[2].value.file.type,'image/jpeg');assert.equal(result.analysis.plate,'123가4567');assert.deepEqual(result.source,f.source);assert(Object.isFrozen(result));assert(Object.isFrozen(result.analysis));assert(!JSON.stringify(result).includes('rawText'));
});

test('performance plates stay in the unsaved proof and unclassified documents never crop',async()=>{
 for(const [documentType,label] of [['performance-1','자동차 성능지 1장'],['performance-2','자동차 성능지 2장'],['unclassified','미분류']]){
  let f;f=fixture({draft:()=>f.envelope(documentType==='unclassified'?{...baseAnalysis(),documentType,label,plateNeedsReview:false,plateStatus:'not-applicable'}:{...ready(),documentType,label})});const result=await f.analyze();assert.equal(result.analysis.documentType,documentType);assert.equal(f.calls.length,1);assert.equal(result.analysis.plate,documentType==='unclassified'?null:'123가4567');
 }
});

test('unknown orientation or review-required direction never triggers an assumed crop',async()=>{
 for(const patch of [{orientation:'unknown',needsReview:true,plateStatus:'review'},{needsReview:true}]){let f;f=fixture({draft:()=>f.envelope({...baseAnalysis(),...patch})});await f.analyze();assert.deepEqual(f.calls.map(c=>c.kind),['draft']);}
});

test('each typed analysis field and document/plate invariants fail closed',async()=>{
 const cases=[{label:'forged'},{rotation:45},{orientation:'sideways'},{needsReview:'false'},{plate:'123X4567'},{plate:'123가4567',plateStatus:'review'},{plateNeedsReview:false},{plateStatus:'not-applicable'},{rawText:'private text'},{documentType:'performance-1',label:'자동차 성능지 1장'},{...ready(),orientation:'unknown'},{...ready(),needsReview:true}];
 for(const patch of cases){let f;f=fixture({draft:()=>f.envelope({...baseAnalysis(),...patch})});await assert.rejects(f.analyze(),e=>e.code==='SCANNER_INVALID_RESPONSE');assert.equal(f.calls.length,1);}
});

test('proof, request identity, real expiry and raw file hash/MIME/dimensions are checked before crop',async()=>{
 const cases=[f=>({requestId:companyId}),f=>({source:{...f.source,sha256:'0'.repeat(64)}}),f=>({source:{...f.source,width:2}}),f=>({source:{...f.source,height:2}}),f=>({source:{...f.source,mimeType:'image/jpeg'}}),()=>({proof:'x'.repeat(4097)}),()=>({proof:'unsafe proof'}),()=>({expiresAt:'2026-02-30T00:00:00Z'}),()=>({expiresAt:new Date(Date.now()-1000).toISOString()}),()=>({expiresAt:new Date(Date.now()+3600000).toISOString()}),()=>({extra:'private'})];
 for(const patch of cases){let f;f=fixture({draft:()=>f.envelope(baseAnalysis(),patch(f))});await assert.rejects(f.analyze(),e=>['SCANNER_INVALID_RESPONSE','DRAFT_EXPIRED'].includes(e.code));assert.equal(f.calls.length,1);}
});

test('crop failure preserves signed pending result and explicit retry never reclassifies',async()=>{
 let attempts=0,f;f=fixture({draft:v=>v.phase==='registration'&&++attempts===1?Promise.reject(failure('OCR_UPSTREAM')):f.envelope(v.phase==='registration'?ready():baseAnalysis())});
 const pending=await f.analyze();assert.equal(pending.notice,'SCANNER_REGISTRATION_RETRY');assert.equal(pending.proof,'opaque.signature');assert.equal(pending.analysis.plateStatus,'pending');const result=await f.analyze(pending);assert.equal(result.analysis.plate,'123가4567');assert.deepEqual(f.calls.filter(c=>c.kind==='draft').map(c=>c.value.phase),['analyze','registration','registration']);assert(!JSON.stringify(pending).includes('private upstream'));
});

test('local crop failure does not discard classification, and pending result still saves original',async()=>{
 const f=fixture({header:()=>Promise.reject(failure('SCANNER_INVALID_IMAGE'))}),result=await f.analyze();assert.equal(result.analysis.plateStatus,'pending');assert.equal(result.notice,'SCANNER_REGISTRATION_RETRY');const saved=await f.save(result);assert.equal(saved.ok,true);assert.equal(f.calls.at(-1).kind,'saveDraft');assert.equal(f.calls.at(-1).value.file,f.file);assert.equal(f.calls.filter(c=>c.kind==='draft').length,1);
});

test('a crop response cannot change classification, direction, original bytes or request identity',async()=>{
 for(const patch of [f=>({source:{...f.source,sha256:'0'.repeat(64)}}),()=>({requestId:companyId}),()=>({analysis:{...ready(),rotation:90}}),()=>({analysis:baseAnalysis()}),()=>({analysis:{...ready(),documentType:'performance-1',label:'자동차 성능지 1장'}})]){let f;f=fixture({draft:v=>f.envelope(v.phase==='registration'?ready():baseAnalysis(),v.phase==='registration'?patch(f):{})});const result=await f.analyze();assert.equal(result.analysis.plateStatus,'pending');assert.equal(result.notice,'SCANNER_REGISTRATION_RETRY');}
});

test('authentication and context errors cannot be downgraded to pending notices',async()=>{
 for(const code of ['FORBIDDEN','UNAUTHORIZED','SCANNER_CONTEXT_CHANGED','42501','DRAFT_EXPIRED']){let f;f=fixture({draft:v=>v.phase==='registration'?Promise.reject(failure(code)):f.envelope()});await assert.rejects(f.analyze(),e=>e.code===code);}
});

test('save and crop retry require the original in-memory result, File, UUID and context',async()=>{
 const f=fixture(),result=await f.analyze(),clone=JSON.parse(JSON.stringify(result));
 for(const args of [{id,file:f.file,result:clone},{id:companyId,file:f.file,result},{id,file:file(),result},{id,file:f.file,result:undefined}])await assert.rejects(f.client.save(context,args,f.check),e=>e.code==='SCANNER_INVALID_INPUT');
 await assert.rejects(f.client.analyze(context,{id,file:f.file,result:clone},f.check),e=>e.code==='SCANNER_INVALID_INPUT');const foreign={...context};await assert.rejects(f.client.save(foreign,{id,file:f.file,result},f.check),e=>e.code==='SCANNER_CONTEXT_CHANGED');assert.equal(f.calls.filter(c=>c.kind==='saveDraft').length,0);
});

test('explicit save validates canonical ACK then exposes only bounded public linkage',async()=>{
 const f=fixture(),result=await f.analyze(),saved=await f.save(result);assert.deepEqual(Object.keys(saved).sort(),['ok','item','duplicate','linkage'].sort());assert.deepEqual(saved.linkage,{status:'linked',group:'registration'});assert.equal(saved.item.filename,f.file.name);assert.equal(saved.duplicate,false);assert(Object.isFrozen(saved.item));assert.deepEqual(Object.keys(f.calls.at(-1).value).sort(),['requestId','file','proof'].sort());
 for(const status of ['linked','existing','unmatched','ambiguous','review','not-applicable','error']){let g;g=fixture({saveDraft:()=>g.ack({linkage:{status}})});assert.equal((await g.save(await g.analyze())).linkage.status,status);}
});

test('malformed or foreign save ACK cannot mark an original saved',async()=>{
 const cases=[f=>({companyId:userId}),()=>({duplicate:'yes'}),f=>({item:{...f.ack().item,filename:'other.png'}}),f=>({item:{...f.ack().item,mimeType:'image/jpeg'}}),f=>({item:{...f.ack().item,size:f.file.size+1}}),f=>({item:{...f.ack().item,createdAt:'broken'}}),f=>({item:{...f.ack().item,revision:2}}),()=>({linkage:{status:'linked',vehicleId:companyId}}),()=>({linkage:{status:'anything'}}),()=>({linkage:{status:'linked',group:'raw'}}),()=>({rawText:'private OCR'}),()=>({linkage:null})];
 for(const patch of cases){let f;f=fixture({saveDraft:()=>f.ack(patch(f))});await assert.rejects(f.save(await f.analyze()),e=>e.code==='SCANNER_INVALID_RESPONSE');}
});

test('OCR failure fallback uploads only the original after an explicit save with no autolink',async()=>{
 const f=fixture(),saved=await f.save(null);assert.deepEqual(f.calls.map(c=>c.kind),['upload']);assert.equal(f.calls[0].value.file,f.file);assert.deepEqual(Object.keys(f.calls[0].value).sort(),['file','requestId']);assert.deepEqual(saved.linkage,{status:'error'});assert.equal(saved.item.filename,f.file.name);
});

test('expired proofs cannot be retried or saved, including expiry during file hashing',async()=>{
 const f=fixture(),result=await f.analyze();f.advance(30*60*1000+1);await assert.rejects(f.analyze(result),e=>e.code==='DRAFT_EXPIRED');await assert.rejects(f.save(result),e=>e.code==='DRAFT_EXPIRED');assert.equal(f.calls.filter(c=>c.kind==='saveDraft').length,0);
 const g=fixture(),other=await g.analyze();const read=g.file.arrayBuffer.bind(g.file);g.file.arrayBuffer=async()=>{g.advance(30*60*1000+1);return read();};await assert.rejects(g.save(other),e=>e.code==='DRAFT_EXPIRED');assert.equal(g.calls.filter(c=>c.kind==='saveDraft').length,0);
});

test('live guards surround every asynchronous stage and prevent stale uploads or UI results',async()=>{
 for(const stage of ['read','digest','analyze','header','registration','saveDraft','upload']){
  let f;const options={};if(['analyze','registration'].includes(stage))options.draft=v=>{const response=f.envelope(v.phase==='registration'?ready():baseAnalysis());if(v.phase===stage)f.hide();return response;};if(stage==='header')options.header=()=>{f.invalidate();return new Blob(['crop'],{type:'image/jpeg'});};if(stage==='digest')options.crypto={subtle:{digest:async(...args)=>{const digest=await webcrypto.subtle.digest(...args);f.hide();return digest;}}};if(stage==='saveDraft')options.saveDraft=()=>{f.invalidate();return f.ack();};if(stage==='upload')options.upload=()=>{f.hide();return f.ack();};f=fixture(options);
  if(stage==='read'){const read=f.file.arrayBuffer.bind(f.file);f.file.arrayBuffer=async()=>{const bytes=await read();f.hide();return bytes;};}
  const task=stage==='upload'?f.save(null):stage==='saveDraft'?f.analyze().then(result=>f.save(result)):f.analyze();await assert.rejects(task,e=>e.code==='SCANNER_CONTEXT_CHANGED');if(['read','digest'].includes(stage))assert.equal(f.calls.length,0);if(stage==='analyze')assert.equal(f.calls.length,1);
 }
 const hold=deferred(),entered=deferred(),f=fixture({draft:()=>{entered.resolve();return hold.promise;}}),task=f.analyze();await entered.promise;f.invalidate();hold.reject(failure('OCR_UPSTREAM'));await assert.rejects(task,e=>e.code==='SCANNER_CONTEXT_CHANGED');
});

test('saved legacy analysis keeps registration filename and leaves performance plates in proof only',async()=>{
 const cases=[{...ready(),filename:'스캔-20261129자동차등록증123가4567.jpg'},{...baseAnalysis(),filename:null},{...baseAnalysis(),documentType:'performance-1',label:'자동차 성능지 1장',plateNeedsReview:false,plateStatus:'not-applicable',filename:null}];
 for(const analysis of cases){let f;f=fixture({saveDraft:()=>f.ack({analysis})});const saved=await f.save(await f.analyze());assert.deepEqual(saved.analysis,analysis);}
 for(const analysis of [{...ready(),filename:'../bad.jpg'},{...ready(),filename:'스캔-20260230자동차등록증123가4567.jpg'},{...ready(),documentType:'performance-1',label:'자동차 성능지 1장',filename:null},{...baseAnalysis(),filename:null,rawText:'forbidden'}]){let f;f=fixture({saveDraft:()=>f.ack({analysis})});await assert.rejects(f.save(await f.analyze()),e=>e.code==='SCANNER_INVALID_RESPONSE');}
});

test('saved registration and performance1 names use the acknowledged Korean date and original MIME extension',async()=>{
 for(const documentType of ['registration','performance-1']){let f;const parsed={...ready(),documentType,label:documentType==='registration'?'자동차 등록증':'자동차 성능지 1장'};f=fixture({draft:()=>f.envelope(parsed),saveDraft:()=>{const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(f.ack().item.createdAt)).map(p=>[p.type,p.value]));const stamp=parts.year+'-'+parts.month+'-'+parts.day;return f.ack({analysis:{...parsed,filename:(documentType==='registration'?'자동차등록증':'성능기록부 1장')+parsed.plate+'(스캔'+stamp+').png'}});}});const saved=await f.save(await f.analyze());assert.equal(saved.item.filename,f.file.name,'Durable raw image ACK retains the original name and byte identity');assert.match(saved.analysis.filename,documentType==='registration'?/^자동차등록증123가4567\(스캔\d{4}-\d{2}-\d{2}\)\.png$/:/^성능기록부 1장123가4567\(스캔\d{4}-\d{2}-\d{2}\)\.png$/);assert.equal(saved.analysis.plate,'123가4567');}
});

test('new saved names reject an unrelated plate, wrong format, MIME suffix or save date',async()=>{
 for(const change of ['plate','format','mime','date']){let f;f=fixture({saveDraft:()=>{const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(f.ack().item.createdAt)).map(p=>[p.type,p.value])),date=parts.year+'-'+parts.month+'-'+parts.day;let name='자동차등록증123가4567(스캔'+date+').png';if(change==='plate')name=name.replace('123가4567','234나5678');if(change==='format')name='등록증123가4567(스캔'+date+').png';if(change==='mime')name=name.replace('.png','.jpg');if(change==='date')name=name.replace(date,date==='2000-01-01'?'2000-01-02':'2000-01-01');return f.ack({analysis:{...ready(),filename:name}});}});await assert.rejects(f.save(await f.analyze()),error=>error.code==='SCANNER_INVALID_RESPONSE');}
});

test('insurance draft proofs and saved metadata keep the original file and never request a registration crop or generated filename',async()=>{
 for(const state of['ready','review','error']){let f;const insurance={...ready(),documentType:'performance-insurance',label:'성능기록부 보험확인서',...(state==='ready'?{}:{plate:null,plateNeedsReview:true,plateStatus:state})};f=fixture({analysis:require('../assets/scanner-analysis.js').analysis,draft:()=>f.envelope(insurance),saveDraft:()=>f.ack({analysis:{...insurance,filename:null},linkage:{status:'not-applicable'}})});const result=await f.analyze();assert.equal(result.analysis.documentType,'performance-insurance');assert.deepEqual(f.calls.map(call=>call.kind),['draft']);const saved=await f.save(result);assert.equal(saved.item.filename,f.file.name);assert.equal(saved.item.mimeType,f.file.type);assert.equal(saved.analysis.filename,null);assert.equal(saved.analysis.plate,insurance.plate);assert.deepEqual(saved.linkage,{status:'not-applicable'});assert.equal(f.calls.at(-1).value.file,f.file);assert.equal(f.calls.filter(call=>call.kind==='header').length,0);}
});

test('insurance proof and saved metadata reject unsupported pending states and renamed output',async()=>{
 const insurance={...ready(),documentType:'performance-insurance',label:'성능기록부 보험확인서'};let pending;pending=fixture({draft:()=>pending.envelope({...insurance,plate:null,plateNeedsReview:true,plateStatus:'pending'})});await assert.rejects(pending.analyze(),error=>error.code==='SCANNER_INVALID_RESPONSE');for(const patch of[{filename:'보험확인서123가4567.png'},{needsReview:true},{orientation:'unknown'}]){let f;f=fixture({draft:()=>f.envelope(insurance),saveDraft:()=>f.ack({analysis:{...insurance,filename:null,...patch},linkage:{status:'not-applicable'}})});await assert.rejects(f.save(await f.analyze()),error=>error.code==='SCANNER_INVALID_RESPONSE');}
});

test('container dimensions cover JPEG, PNG and WebP without decoding or external calls',async()=>{
 const jpeg=Buffer.from([255,216,255,192,0,11,8,0,3,0,2,1,1,17,0,255,217]);
 const webp=Buffer.alloc(26);webp.write('RIFF');webp.writeUInt32LE(18,4);webp.write('WEBPVP8L',8);webp.writeUInt32LE(5,16);webp[20]=47;webp.writeUInt32LE(1+(2<<14),21);
 for(const [bytes,type,width,height] of [[PNG,'image/png',1,1],[jpeg,'image/jpeg',2,3],[webp,'image/webp',2,3]]){let f;const original=new File([bytes],'original.'+(type==='image/jpeg'?'jpg':type.split('/')[1]),{type});f=fixture({file:original,bytes,draft:()=>f.envelope({...baseAnalysis(),orientation:'unknown',needsReview:true,plateStatus:'review'},{source:{...f.source,width,height}})});const result=await f.analyze();assert.equal(result.source.width,width);assert.equal(result.source.height,height);}
 for(const [bytes,type] of [[PNG,'image/jpeg'],[Buffer.from('not an image'),'image/png']]){const f=fixture({file:new File([bytes],'test.png',{type}),bytes});await assert.rejects(f.analyze(),e=>e.code==='SCANNER_INVALID_IMAGE');assert.equal(f.calls.length,0);}
});

test('invalid filenames, oversized files and inactive context fail before any request',async()=>{
 for(const original of [new File(['x'],'../private.png',{type:'image/png'}),new File(['x'],'x.svg',{type:'image/svg+xml'}),new File([new Uint8Array(5*1024*1024+1)],'big.png',{type:'image/png'})]){const f=fixture({file:original});await assert.rejects(f.analyze(),e=>e.code==='SCANNER_INVALID_INPUT');assert.equal(f.calls.length,0);}
 const f=fixture();f.invalidate();await assert.rejects(f.analyze(),e=>e.code==='SCANNER_CONTEXT_CHANGED');assert.equal(f.calls.length,0);
});
