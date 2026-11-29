'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const analysisApi=require('../assets/scanner-analysis.js'),imageApi=require('../assets/scanner-image.js'),clientApi=require('../assets/scanner-client.js');
const id=n=>'33333333-3333-4333-8333-'+String(n).padStart(12,'0'),company='11111111-1111-4111-8111-111111111111',context={key:'synthetic-company-user-session'};
const old=(type='registration')=>({documentType:type,label:analysisApi.LABELS[type],rotation:0,orientation:'portrait',needsReview:false});
const ready=(plate='123가4567',date='20261129')=>({...old(),plate,plateNeedsReview:false,plateStatus:'ready',filename:'스캔-'+date+'자동차등록증'+plate+'.jpg'});
const pending=()=>({...old(),plate:null,plateNeedsReview:true,plateStatus:'pending',filename:null});
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const png=new File([new Uint8Array([137,80,78,71,13,10,26,10,0])],'original.png',{type:'image/png'});
const jpeg=new Blob([new Uint8Array([255,216,255,224,0,1])],{type:'image/jpeg'});
const row=(n=1)=>({id:id(n),revision:1,filename:png.name,mimeType:png.type,size:png.size,createdAt:'2026-11-28T15:00:00.123456Z',updatedAt:'2026-11-28T15:00:00.123456Z'});
const page=(items,extra={})=>({ok:true,companyId:company,items,nextCursor:null,...extra});

test('five-field legacy results expand into explicit pending or not-applicable metadata without inventing a plate',()=>{
 assert.deepEqual(analysisApi.analysis(old()),pending());
 assert.deepEqual(analysisApi.analysis(old('performance-1')),{...old('performance-1'),plate:null,plateNeedsReview:false,plateStatus:'not-applicable',filename:null});
 const fromDb=analysisApi.analysis(ready());assert.equal(fromDb.plate,'123가4567');assert.equal(fromDb.filename,'스캔-20261129자동차등록증123가4567.jpg');assert(Object.isFrozen(fromDb));assert.deepEqual(Object.keys(fromDb),['documentType','label','rotation','orientation','needsReview','plate','plateNeedsReview','plateStatus','filename']);
});

test('metadata validates modern and old regional plate names including the original one-digit regional series',()=>{
 for(const plate of ['12가3456','123허4567','서울2나1234','서울52가1234','경기123허4567'])assert.equal(analysisApi.analysis(ready(plate)).plate,plate);
 for(const plate of ['123A4567','12카3456','../123가4567','12 가3456'])assert.throws(()=>analysisApi.analysis(ready(plate)),{code:'SCANNER_INVALID_RESPONSE'});
});

test('unknown and inconsistent plate statuses cannot become durable filename-ready results',()=>{
 const invalid=[{...ready(),plateStatus:'unknown'},{...ready(),plateStatus:'pending'},{...ready(),plate:null},{...ready(),plateNeedsReview:true},{...ready(),filename:null},{...pending(),plateStatus:'ready'},{...ready(),plateStatus:'review',plateNeedsReview:true,filename:null},{...ready(),plateStatus:'error',plateNeedsReview:true,filename:null},{...pending(),plateStatus:'not-applicable',plateNeedsReview:false},{...pending(),plateNeedsReview:false},{...old('performance-1'),plate:null,plateNeedsReview:true,plateStatus:'not-applicable',filename:null},{...ready(),documentType:'performance-1',label:'자동차 성능지 1장'}];
 for(const value of invalid)assert.throws(()=>analysisApi.analysis(value),{code:'SCANNER_INVALID_RESPONSE'});
 for(const state of ['pending','review','error'])assert.equal(analysisApi.analysis({...pending(),plateStatus:state}).plateStatus,state);
});

test('unsafe, mismatched and calendar-invalid generated filenames are rejected',()=>{
 for(const filename of ['../스캔-20261129자동차등록증123가4567.jpg','스캔-20261129자동차등록증12나3456.jpg','스캔-20261129자동차등록증123가4567.png','스캔-20261399자동차등록증123가4567.jpg','스캔-20230229자동차등록증123가4567.jpg','스캔-00000000자동차등록증123가4567.jpg'])assert.throws(()=>analysisApi.analysis({...ready(),filename}),{code:'SCANNER_INVALID_RESPONSE'});
 assert.equal(analysisApi.analysis(ready('123가4567','20240229')).filename,'스캔-20240229자동차등록증123가4567.jpg');
 assert.throws(()=>analysisApi.analysis({...ready(),rawText:'private OCR text'}),{code:'SCANNER_INVALID_RESPONSE'});
});

test('priming server metadata supplies a shared ready result without another OCR request',async()=>{
 let calls=0;const changes=[],queue=analysisApi.create({current:()=>true,request:async()=>{calls++;return ready();},onChange:entry=>changes.push(entry)});
 assert.equal(queue.prime(row(),ready()),true);assert.equal(queue.get(id(1)).analysis.plate,'123가4567');
 const a=queue.enqueue(row()),b=queue.enqueue(row());assert.strictEqual(a,b);assert.equal((await a).analysis.filename,ready().filename);assert.equal(calls,0);assert.deepEqual(changes.map(x=>x.status),['ready']);
 queue.dispose();assert.equal(queue.prime(row(),ready()),false);assert.equal(queue.get(id(1)),null);
});

test('priming cannot overwrite in-flight work, and metadata retry remains explicit after an error',async()=>{
 let calls=0;const gate=deferred(),queue=analysisApi.create({current:()=>true,request:async()=>{calls++;if(calls===1)return gate.promise;return ready();}}),first=queue.enqueue(row());await tick();
 assert.equal(queue.prime(row(),ready()),false);gate.reject(Object.assign(Error('private source URL'),{code:'OCR_UPSTREAM'}));const error=await first;assert.equal(error.status,'error');assert.equal(calls,1);assert.equal((await queue.enqueue(row())).status,'error');assert.equal(calls,1);
 assert.equal((await queue.enqueue(row(),{retry:true})).analysis.plate,'123가4567');assert.equal(calls,2);queue.dispose();
});

test('header dimensions always crop the upright top thirty percent and round up one partial row',()=>{
 for(const [rotation,expected]of [[0,{width:7,height:4,fullHeight:11}],[90,{width:11,height:3,fullHeight:7}],[180,{width:7,height:4,fullHeight:11}],[270,{width:11,height:3,fullHeight:7}]])assert.deepEqual(imageApi.dimensions(7,11,rotation,true),expected);
 assert.deepEqual(imageApi.dimensions(7,11,90,false),{width:11,height:7,fullHeight:7});
 for(const args of [[0,10,0],[10,0,0],[1.2,10,0],[7,11,45],[8000,5001,0],[Infinity,10,0]])assert.throws(()=>imageApi.dimensions(...args),{code:'SCANNER_INVALID_IMAGE'});
 assert.equal(imageApi.dimensions(8000,5000,270,true).height,2400);
});

function canvasFixture({decodeGate,encodeGate,size=10}={}){
 const events=[],canvases=[],closed=[],bitmap={width:7,height:11,close:()=>closed.push(true)},root={Blob,URL:{createObjectURL(){throw Error('Bitmap path must not create a temporary URL');}},document:{createElement(tag){assert.equal(tag,'canvas');const canvas={width:0,height:0,getContext(type){assert.equal(type,'2d');return{fillStyle:'',fillRect(...args){events.push(['fill',...args]);},translate(...args){events.push(['translate',...args]);},rotate(...args){events.push(['rotate',...args]);},drawImage(...args){events.push(['draw',...args.slice(1)]);}};},toBlob(callback,mime,quality){events.push(['encode',this.width,this.height,mime,quality]);const done=()=>callback(new Blob([new Uint8Array(size)],{type:'image/jpeg'}));if(encodeGate)encodeGate.promise.then(done);else done();}};canvases.push(canvas);return canvas;}}};
 root.createImageBitmap=async()=>{if(decodeGate)await decodeGate.promise;return bitmap;};
 vm.runInNewContext(fs.readFileSync(require.resolve('../assets/scanner-image.js'),'utf8'),{window:root});return{api:root.SnoteScannerImage,events,closed,canvases};
}

test('header conversion uses a full-resolution derivative and releases the decoded bitmap',async()=>{
 const f=canvasFixture(),result=await f.api.header(png,90,()=>true);assert.equal(result.type,'image/jpeg');assert.deepEqual(f.events.find(x=>x[0]==='translate'),['translate',5.5,3.5]);assert.deepEqual(f.events.find(x=>x[0]==='draw'),['draw',-3.5,-5.5,7,11]);assert.deepEqual(f.events.find(x=>x[0]==='encode'),['encode',11,3,'image/jpeg',.94]);assert.deepEqual(f.closed,[true]);assert.equal(f.canvases[0].width,0);assert.equal(f.canvases[0].height,0);
});

test('loss of scope during decode or encode discards a derived image before export',async()=>{
 for(const stage of ['decode','encode']){let active=true;const gate=deferred(),f=canvasFixture(stage==='decode'?{decodeGate:gate}:{encodeGate:gate}),promise=f.api.header(png,0,()=>active);await tick();active=false;gate.resolve();await assert.rejects(promise,{code:'SCANNER_CONTEXT_CHANGED'});assert.deepEqual(f.closed,[true]);if(stage==='decode')assert.equal(f.canvases.length,0);}
});

const clientGlobals=new WeakMap();
function clientFixture(t,{reply,convert}={}){
 if(!clientGlobals.has(t)){clientGlobals.set(t,globalThis.SnoteScannerImage);t.after(()=>{const previous=clientGlobals.get(t);if(previous===undefined)delete globalThis.SnoteScannerImage;else globalThis.SnoteScannerImage=previous;clientGlobals.delete(t);});}
 let active=true;const events=[],urls=[],revoked=[],opened=[],clicked=[];
 globalThis.SnoteScannerImage={jpeg:async(blob,rotation,current)=>{events.push(['convert',blob,rotation,current]);return convert?convert(blob,rotation,current):jpeg;}};
 const document={body:{append(){}},createElement(tag){assert.equal(tag,'a');return{href:'',download:'',click(){clicked.push({href:this.href,name:this.download});},remove(){}};}};
 const client=clientApi.create({current:()=>active,companyId:()=>company,analysis:analysisApi.analysis,request:async(_context,value,check)=>{events.push(['request',value]);if(reply)return reply(value,check);return value.action==='read'?png:page([row()]);},createURL:blob=>{const url='blob:synthetic-'+urls.length;urls.push({url,blob});return url;},revokeURL:url=>revoked.push(url),document,openViewer:async value=>{opened.push(value);return true;}});
 t.after(()=>client.reset());return{client,events,urls,revoked,opened,clicked,invalidate(){active=false;}};
}

test('list sidecars preserve canonical seven-field rows and remain lazy until a byte read',async t=>{
 const input=row(),original=structuredClone(input),f=clientFixture(t,{reply:async()=>page([input],{analyses:{[input.id]:ready()},analysisAvailable:true})}),actual=await f.client.list(context);
 assert.deepEqual(actual.items[0],original);assert.equal(Object.keys(actual.items[0]).length,7);assert.equal(actual.analyses[input.id].filename,ready().filename);assert.equal(actual.analysisAvailable,true);assert(Object.isFrozen(actual.analyses));assert.deepEqual(f.events.map(x=>x[0]),['request']);assert.equal(f.urls.length,0);assert.deepEqual(input,original);
});

test('foreign analysis IDs and malformed metadata fail closed without fetching image bytes',async t=>{
 for(const analyses of [{[id(2)]:ready()},{[id(1)]:{...ready(),plateStatus:'unknown'}},[],{[id(1)]:{...ready(),filename:'../private.jpg'}}]){const f=clientFixture(t,{reply:async()=>page([row()],{analyses})});await assert.rejects(f.client.list(context),{code:'SCANNER_INVALID_RESPONSE'});assert.equal(f.events.length,1);assert.equal(f.urls.length,0);}
});

test('a server metadata-availability flag is explicit boolean while legacy omission stays compatible',async t=>{
 for(const value of [false,true]){const f=clientFixture(t,{reply:async()=>page([row()],{analysisAvailable:value})});assert.equal((await f.client.list(context)).analysisAvailable,value);}
 const legacy=clientFixture(t);assert.equal((await legacy.client.list(context)).analysisAvailable,true);
 for(const value of ['false',0,null,{}]){const f=clientFixture(t,{reply:async()=>page([row()],{analysisAvailable:value})});await assert.rejects(f.client.list(context),{code:'SCANNER_INVALID_RESPONSE'});}
});

test('presentation reads authenticated original bytes, converts to JPEG, and leaves original download identity unchanged',async t=>{
 const f=clientFixture(t),original=row(),style={jpeg:true,rotation:90,filename:ready().filename};await f.client.list(context);assert(await f.client.open(context,original,null,()=>true,style));assert.strictEqual(f.events.find(x=>x[0]==='convert')[1],png);assert.equal(f.events.find(x=>x[0]==='convert')[2],90);assert(f.events.find(x=>x[0]==='convert')[3]());assert.strictEqual(f.urls[0].blob,jpeg);assert.equal(f.opened[0].alt,ready().filename+' 확대');assert(f.opened[0].download());assert.equal(f.clicked[0].name,ready().filename);
 assert(await f.client.download(context,original));assert.equal(f.clicked[1].name,'original.png');assert.strictEqual(f.urls[1].blob,png);assert.equal(f.events.filter(x=>x[0]==='convert').length,1);assert.deepEqual(original,row());
});

test('derived download uses JPEG bytes with the generated name and cannot accept a path filename',async t=>{
 const f=clientFixture(t);await f.client.list(context);assert(await f.client.download(context,row(),()=>true,{jpeg:true,rotation:0,filename:ready().filename}));assert.equal(f.clicked[0].name,ready().filename);assert.equal(f.urls[0].blob.type,'image/jpeg');
 await assert.rejects(f.client.download(context,row(),()=>true,{jpeg:true,rotation:0,filename:'../scan.jpg'}),{code:'SCANNER_INVALID_INPUT'});assert.equal(f.clicked.length,1);
});

test('caller or actor revocation during conversion cannot create or download a derived URL',async t=>{
 for(const mode of ['caller','actor']){let caller=true;const gate=deferred(),f=clientFixture(t,{convert:()=>gate.promise});await f.client.list(context);const output=f.client.download(context,row(),()=>caller,{jpeg:true,rotation:0,filename:ready().filename});await tick();if(mode==='caller')caller=false;else f.invalidate();gate.resolve(jpeg);await assert.rejects(output,{code:'SCANNER_CONTEXT_CHANGED'});assert.equal(f.urls.length,0);assert.equal(f.clicked.length,0);}
});

test('a newer popup selection prevents an older pending conversion from opening or replacing it',async t=>{
 const gates=[deferred(),deferred()];let converted=0;const f=clientFixture(t,{convert:()=>gates[converted++].promise});await f.client.list(context);
 const style={jpeg:true,rotation:0,filename:ready().filename},first=f.client.open(context,row(),null,()=>true,style);await tick();const second=f.client.open(context,row(),null,()=>true,style);await tick();
 gates[0].resolve(jpeg);await assert.rejects(first,{code:'SCANNER_CONTEXT_CHANGED'});assert.equal(f.urls.length,0);assert.equal(f.opened.length,0);
 gates[1].resolve(jpeg);assert.equal(await second,true);assert.equal(f.urls.length,1);assert.equal(f.opened.length,1);assert(f.opened[0].isCurrent());
});

test('upload retries continue matching the original canonical ACK after a metadata list changes its display name',async t=>{
 const source=row(),f=clientFixture(t,{reply:async value=>value.action==='upload'?{ok:true,companyId:company,item:source,duplicate:true}:page([source],{analyses:{[source.id]:ready()}})});await f.client.list(context);const actual=await f.client.upload(context,{requestId:id(99),file:png});assert.equal(actual.item.filename,png.name);assert.equal(actual.item.mimeType,'image/png');assert.equal(actual.duplicate,true);assert.equal(actual.item.revision,1);assert.equal(Object.hasOwn(actual.item,'plate'),false);assert.equal(f.events.filter(x=>x[0]==='convert').length,0);
});
