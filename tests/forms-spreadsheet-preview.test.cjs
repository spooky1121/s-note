'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const ROOT=path.resolve(__dirname,'..'),XLSX=require('../assets/vendor/sheetjs-0.20.3/xlsx.full.min.js');
const source=fs.readFileSync(path.join(ROOT,'assets/forms-spreadsheet-worker.js'),'utf8'),library=fs.readFileSync(path.join(ROOT,'assets/vendor/sheetjs-0.20.3/xlsx.full.min.js'),'utf8');
function workbook({type='xlsx',wide=false}={}){
 const book=XLSX.utils.book_new(),first=XLSX.utils.aoa_to_sheet([['SYNTHETIC 한글','문자','계산'],['<img src=x onerror=alert(1)>','=WEBSERVICE("https://foreign.invalid")',3],['문서 제목','한글·특수문자 & < >',1234.5]]);first.C2={t:'n',f:'1+2',v:3};first.A3.l={Target:'https://foreign.invalid/private?cell=secret'};
 if(wide){first.A201={t:'s',v:'outside preview'};first.AE1={t:'s',v:'outside column'};first['!ref']='A1:AE201';}
 XLSX.utils.book_append_sheet(book,first,'인쇄·저장 양식');XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([['SECOND SHEET'],['두번째 시트']]),'두번째 시트');
 if(wide)for(let i=3;i<=11;i++)XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([[String(i)]]),'시트'+i);
 return new Uint8Array(XLSX.write(book,{type:'array',bookType:type,compression:true,bookSST:true}));
}
function workerFixture(){
 let context,respond;const network=[];
 const sandbox={console,ArrayBuffer,Uint8Array,Uint16Array,Uint32Array,DataView,TextDecoder,TextEncoder,Blob,DecompressionStream,ReadableStream,TransformStream,WritableStream,setTimeout,clearTimeout,fetch:()=>network.push('fetch'),postMessage:value=>respond(value)};sandbox.self=sandbox;
 sandbox.importScripts=name=>{assert.equal(name,'./vendor/sheetjs-0.20.3/xlsx.full.min.js');vm.runInContext(library,context,{filename:'xlsx.full.min.js'});};context=vm.createContext(sandbox);vm.runInContext(source,context,{filename:'forms-spreadsheet-worker.js'});
 return{network,parse:async(bytes,filename)=>new Promise(resolve=>{respond=resolve;sandbox.onmessage({data:{id:1,filename,buffer:bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)}});})};
}
test('vendored library and both release licenses match pinned SHA metadata',()=>{
 const m=JSON.parse(fs.readFileSync(path.join(ROOT,'assets/vendor/sheetjs-0.20.3/manifest.json'),'utf8'));assert.equal(XLSX.version,'0.20.3');assert.equal(m.version,'0.20.3');assert.equal(m.license,'Apache-2.0');assert.match(m.mirrorCommit,/^[a-f0-9]{40}$/);assert.match(m.independentLockCorroboration.url,/package-lock\.json$/);
 for(const [name,value]of Object.entries(m.files))assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT,'assets/vendor/sheetjs-0.20.3',name))).digest('hex'),value.sha256);
});
for(const type of ['xlsx','xls'])test('real '+type+' preserves two sheets, Korean text and cached values without executing formula/link/HTML',async()=>{
 const f=workerFixture(),result=await f.parse(workbook({type}),'synthetic.'+type);assert.equal(result.ok,true);const q=JSON.parse(JSON.stringify(result.result));assert.equal(q.sheets.length,2);assert.equal(q.sheets[0].name,'인쇄·저장 양식');assert.deepEqual(q.sheets[0].rows[0],['SYNTHETIC 한글','문자','계산']);assert.equal(q.sheets[0].rows[1][0],'<img src=x onerror=alert(1)>');assert.equal(q.sheets[0].rows[1][1],'=WEBSERVICE("https://foreign.invalid")');assert.equal(q.sheets[0].rows[1][2],'3');assert.equal(q.sheets[1].rows[0][0],'SECOND SHEET');assert.deepEqual(f.network,[]);assert.equal(q.sheets[0].rows.some(row=>row.some(cell=>typeof cell!=='string')),false);
});
test('preview bounds large dimensions and extra sheets before returning text arrays',async()=>{
 const r=await workerFixture().parse(workbook({wide:true}),'wide.xlsx');assert.equal(r.ok,true);assert.equal(r.result.sheets.length,10);assert.equal(r.result.truncated,true);assert.equal(r.result.sheets[0].rows.length,200);assert.equal(r.result.sheets[0].rows[0].length,30);assert.equal(r.result.sheets[0].truncated,true);assert.equal(r.result.sheets.flatMap(s=>s.rows.flat()).includes('outside preview'),false);assert.equal(r.result.sheets.flatMap(s=>s.rows.flat()).includes('outside column'),false);
});
test('cell and aggregate text budgets clip text without a broken surrogate pair',async()=>{
 const book=XLSX.utils.book_new(),sheet=XLSX.utils.aoa_to_sheet([['a'.repeat(999)+'😀'+'b'.repeat(2000)]]);XLSX.utils.book_append_sheet(book,sheet,'long');const bytes=new Uint8Array(XLSX.write(book,{type:'array',bookType:'xlsx',compression:true}));const r=await workerFixture().parse(bytes,'long.xlsx');assert.equal(r.ok,true);assert.equal(r.result.truncated,true);assert.equal(r.result.sheets[0].rows[0][0],'a'.repeat(999));
});
test('the aggregate character budget stops otherwise small repeated cells across worksheets',async()=>{
 const book=XLSX.utils.book_new(),sheet=XLSX.utils.aoa_to_sheet(Array.from({length:30},()=>Array.from({length:30},()=> 'a'.repeat(2000))));XLSX.utils.book_append_sheet(book,sheet,'budget');const bytes=new Uint8Array(XLSX.write(book,{type:'array',bookType:'xlsx',compression:true}));const r=await workerFixture().parse(bytes,'budget.xlsx');assert.equal(r.ok,true);assert.equal(r.result.truncated,true);assert.equal(r.result.sheets.flatMap(s=>s.rows.flat()).reduce((n,s)=>n+s.length,0),500000);
});
test('HTML/CSV disguised as Excel and malformed ZIP/CFB never reach the parser',async()=>{
 const f=workerFixture();for(const name of ['payload.xls','payload.xlsx']){const r=await f.parse(new TextEncoder().encode('<table><script>alert(1)</script></table>'),name);assert.equal(r.ok,false);assert.equal(r.code,'SPREADSHEET_INVALID_FILE');}
 const r=await f.parse(new Uint8Array([80,75,3,4]),'broken.xlsx');assert.equal(r.ok,false);assert.equal(r.code,'SPREADSHEET_INVALID_FILE');
});
test('forged ZIP expansion declarations stop during bounded native decompression',async()=>{
 const bytes=workbook(),view=new DataView(bytes.buffer);let changed=false;
 for(let n=0;n+46<bytes.length;n++)if(view.getUint32(n,true)===0x02014b50&&view.getUint16(n+10,true)===8&&view.getUint32(n+24,true)>32){const local=view.getUint32(n+42,true);view.setUint32(n+24,1,true);if(!(view.getUint16(n+8,true)&8))view.setUint32(local+22,1,true);changed=true;break;}
 assert(changed);const r=await workerFixture().parse(bytes,'forged.xlsx');assert.equal(r.ok,false);assert.equal(r.code,'SPREADSHEET_TOO_COMPLEX');
});
function clientFixture(t,{respond=true,value}={}){
 const old={Worker:globalThis.Worker,location:globalThis.location,document:globalThis.document};const workers=[];globalThis.location={href:'https://forms.example/index.html',origin:'https://forms.example'};globalThis.document={baseURI:'https://forms.example/index.html'};
 class Worker{constructor(url){assert.equal(url,'https://forms.example/assets/forms-spreadsheet-worker.js?v=2.278');this.terminated=false;workers.push(this);}postMessage(message){this.message=message;if(respond)setTimeout(()=>this.onmessage?.({data:{id:message.id,ok:true,result:value||{sheets:[{name:'safe',rows:[['text']],truncated:false}],truncated:false}}}),0);}terminate(){this.terminated=true;}}
 globalThis.Worker=Worker;t.after(()=>{for(const[k,v]of Object.entries(old))if(v===undefined)delete globalThis[k];else globalThis[k]=v;});const api=require('../assets/forms-spreadsheet-preview.js');const client=api.create({timeoutMs:500});t.after(()=>client.destroy());return{client,workers,api};
}
test('instance returns bounded text and terminates its worker after success',async t=>{const f=clientFixture(t),r=await f.client.parse(new Blob(['bytes']),{filename:'forms.xlsx'});assert.equal(r.sheets[0].rows[0][0],'text');assert.equal(r.limits.rows,200);assert.equal(f.workers[0].terminated,true);});
test('cancelled local file reads do not create a late worker or settle a replacement request',async t=>{
 const f=clientFixture(t);let release;const blob=new Blob(['bytes']);blob.arrayBuffer=()=>new Promise(r=>{release=r;});const first=f.client.parse(blob,{filename:'forms.xlsx'});f.client.cancel();await assert.rejects(first,e=>e.code==='SPREADSHEET_CANCELLED');const second=await f.client.parse(new Blob(['new']),{filename:'replacement.xls'});release(new ArrayBuffer(5));await new Promise(r=>setImmediate(r));assert.equal(second.sheets[0].rows[0][0],'text');assert.equal(f.workers.length,1);
});
test('a changed account context terminates an in-flight workbook before it can return',async t=>{
 const f=clientFixture(t,{respond:false});let valid=true;const p=f.client.parse(new Blob(['bytes']),{filename:'forms.xlsx',isCurrent:()=>valid});await new Promise(r=>setImmediate(r));valid=false;await assert.rejects(p,e=>e.code==='SPREADSHEET_CONTEXT_CHANGED');assert.equal(f.workers[0].terminated,true);
});
test('time limit terminates a stuck parser and leaves the instance reusable',async t=>{
 const f=clientFixture(t,{respond:false}),client=f.api.create({timeoutMs:15});const p=client.parse(new Blob(['bytes']),{filename:'forms.xlsx'});await assert.rejects(p,e=>e.code==='SPREADSHEET_TIMEOUT');assert.equal(f.workers[0].terminated,true);client.destroy();
});
test('invalid or oversized input and invalid worker output fail closed',async t=>{
 const f=clientFixture(t,{value:{sheets:[{name:'bad',rows:[['a'.repeat(1001)]],truncated:false}],truncated:false}});await assert.rejects(f.client.parse(new Blob(['bad']),{filename:'forms.html'}),e=>e.code==='SPREADSHEET_INVALID_FILE');assert.equal(f.workers.length,0);await assert.rejects(f.client.parse(new Blob([new Uint8Array(5*1024*1024+1)]),{filename:'large.xlsx'}),e=>e.code==='SPREADSHEET_INVALID_FILE');await assert.rejects(f.client.parse(new Blob(['bytes']),{filename:'forms.xlsx'}),e=>e.code==='SPREADSHEET_INVALID_RESPONSE');assert.equal(f.workers[0].terminated,true);
});
if(process.env.SNOTE_EXCEL_FIXTURE_DIR){fs.mkdirSync(process.env.SNOTE_EXCEL_FIXTURE_DIR,{recursive:true});for(const type of ['xls','xlsx'])fs.writeFileSync(path.join(process.env.SNOTE_EXCEL_FIXTURE_DIR,'two-sheets.'+type),workbook({type}));}
