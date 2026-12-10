import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,existsSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import vm from 'node:vm';
import {createHash,webcrypto} from 'node:crypto';
import {TextEncoder} from 'node:util';

const ROOT=fileURLToPath(new URL('../',import.meta.url));
const code=readFileSync(path.join(ROOT,'assets/vehicle-catalog.js'),'utf8');
const VERSION='bravi-20261210-v1',PROVIDER='bravi_encar_api',SOURCE='https://api2.bravi.co.kr/catalog-flat';
const FIELDS=['manufacturer_code','model_group_code','model_code','badge_group_code','badge_code','badge_detail_code'];
const clone=value=>JSON.parse(JSON.stringify(value)),hash=value=>createHash('sha256').update(value).digest('hex');
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const item=(overrides={})=>({manufacturer_code:'001',manufacturer_value:'가상 제조사',model_group_code:'001',model_group_value:'가상 차명',model_code:'084',model_value:'가상 세부모델',badge_group_code:'163019',badge_group_value:'가솔린 1600cc',badge_code:'016',badge_value:'같은 트림',badge_detail_code:null,badge_detail_value:null,listing_count:0,manufacturer_eng_name:'Synthetic Motors',model_group_eng_name:null,model_eng_name:null,badge_group_eng_name:null,badge_eng_name:'Synthetic Trim',badge_detail_eng_name:null,extra_provider_data:{unchanged:['원형',1,null]},...overrides});
const NATIVE=[item(),item({badge_code:'017'}),item({badge_group_code:'163020',badge_group_value:'디젤 1600cc',badge_detail_code:'001',badge_detail_value:'세부 패키지'}),item({manufacturer_code:'002',manufacturer_value:'다른 가상 제조사',model_group_value:'다른 차명',model_value:'다른 세부모델'}),item({model_code:'085',model_value:'등급 미기재 모델',badge_group_code:null,badge_group_value:null,badge_code:null,badge_value:null})];
const temporary=mkdtempSync(path.join(tmpdir(),'snote-bravi-catalog-unit-'));
let RAW,MANIFEST;
try{
 const input=path.join(temporary,'synthetic-items.json'),output=path.join(temporary,'runtime.json'),manifest=path.join(temporary,'manifest.json');writeFileSync(input,JSON.stringify(NATIVE));
 const built=spawnSync('python3',[path.join(ROOT,'scripts/build-bravi-vehicle-catalog.py'),input,'--expected-total',String(NATIVE.length),'--output',output,'--manifest-output',manifest],{encoding:'utf8'});assert.equal(built.status,0,built.stderr);
 RAW=readFileSync(output,'utf8');MANIFEST=JSON.parse(readFileSync(manifest,'utf8'));
}finally{rmSync(temporary,{recursive:true,force:true});}
const DATA=JSON.parse(RAW),ID_OF=row=>'bravi-'+hash(JSON.stringify(FIELDS.map(field=>row[field]))).slice(0,24);
const FIRST_ID=ID_OF(NATIVE[0]);
const metadata=(extra={})=>({dataset_version:VERSION,manifest_sha256:hash(RAW),entry_count:NATIVE.length,...extra});
function rewritten(data){const raw=JSON.stringify(data),manifest={...clone(MANIFEST),bytes:Buffer.byteLength(raw),sha256:hash(raw)};return {raw,manifest};}
function fixture({raw=RAW,manifest=MANIFEST,fetch,crypto=webcrypto}={}){
 const requests=[],events=[];
 const context={TextEncoder,crypto,CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail;}},document:{dispatchEvent(event){events.push(clone({type:event.type,detail:event.detail}));}},fetch:async(url,options)=>{requests.push({url,options});if(fetch)return fetch(url,requests.length);return {ok:true,text:async()=>url.includes('.manifest.json')?JSON.stringify(manifest):raw};}};
 Object.defineProperty(context,'localStorage',{get(){throw Error('No legacy, private or browser taxonomy cache may be read');}});context.window=context;vm.createContext(context);vm.runInContext(code,context,{filename:'vehicle-catalog.js'});return {context,api:context.SnoteVehicleCatalog,requests,events};
}
const sourceDocument=(raw=RAW,manifest=MANIFEST)=>({ok:true,text:async()=>raw});

test('complete builder output is published once only after manifest, raw bytes and every stable ID verify',async()=>{
 const gate=deferred(),f=fixture({fetch:async url=>url.includes('.manifest.json')?{ok:true,text:async()=>JSON.stringify(MANIFEST)}:gate.promise});
 assert.equal(f.requests.length,1);assert.match(f.requests[0].url,/vehicle-catalog\.manifest\.json\?v=bravi-20261210-v1$/);assert.equal(f.api.rows().length,0);assert.equal(f.api.get(FIRST_ID),null);assert.equal(f.api.version(),null);assert.deepEqual(f.events,[]);
 await Promise.resolve();await Promise.resolve();gate.resolve({ok:true,text:async()=>RAW});assert.equal(await f.api.ready,f.api);assert.equal(f.requests.length,2);assert.match(f.requests[1].url,/vehicle-catalog\.json\?v=bravi-20261210-v1$/);
 for(const request of f.requests){assert.equal(request.options.credentials,'same-origin');assert.equal(request.options.cache,'no-cache');}
 assert.equal(f.api.rows().length,NATIVE.length);assert.equal(f.api.version(),VERSION);assert.equal(f.api.manifestSha256(),hash(RAW));
 assert.deepEqual(f.events,[{type:'snote:catalog-ready',detail:{datasetVersion:VERSION,version:VERSION,entryCount:NATIVE.length,manifestSha256:hash(RAW)}}]);
 vm.runInContext(code,f.context);assert.equal(f.context.SnoteVehicleCatalog,f.api);assert.equal(f.requests.length,2);assert.equal(f.events.length,1);
});

test('native hierarchy maps badge to trim while fuel/displacement group and detail stay in the visible choice',async()=>{
 const {api}=fixture();await api.ready;const row=api.get(FIRST_ID);assert.deepEqual(clone({make:row.make,group:row.group,model:row.model,grade:row.grade,subgrade:row.subgrade}),{make:'가상 제조사',group:'가상 차명',model:'가상 세부모델',grade:'같은 트림',subgrade:''});
 const detailed=api.get(ID_OF(NATIVE[2]));assert.equal(detailed.grade,'같은 트림');assert.equal(detailed.subgrade,'세부 패키지');assert.match(api.choiceLabel(detailed),/디젤 1600cc · 같은 트림 · 세부 패키지/);
 assert(!/bravi-|163020|084/.test(api.choiceLabel(detailed)));assert.equal(api.choiceLabel(api.get(ID_OF(NATIVE[4]))),'트림명 미기재');
 assert.equal(api.rows().filter(row=>row.listing_count===0).length,NATIVE.length,'Zero-listing provider rows must not be filtered');
});

test('equal labels with different six-code identities remain separate and get no code-bearing option text',async()=>{
 const {api}=fixture();await api.ready;const a=api.get(ID_OF(NATIVE[0])),b=api.get(ID_OF(NATIVE[1]));assert.notEqual(a.id,b.id);assert.equal(a.grade,b.grade);assert.notEqual(api.choiceLabel(a),api.choiceLabel(b));assert(!/bravi-|016|017/.test(api.choiceLabel(a)+api.choiceLabel(b)));assert.equal(new Set(api.rows().map(row=>row.id)).size,NATIVE.length);
});

test('references retain all original native and English fields, six string codes, nulls and unknown extensions',async()=>{
 const {api}=fixture();await api.ready;for(const native of NATIVE){const row=api.get(ID_OF(native)),reference=api.reference(row);assert.equal(reference.datasetVersion,VERSION);assert.equal(reference.provider,PROVIDER);assert.equal(reference.sourceUrl,SOURCE);assert.equal(reference.researchId,row.id);assert.deepEqual(clone(reference.sourceRecord),native);for(const field of FIELDS)assert.equal(reference[field],native[field]);assert.equal(reference.manufacturer_eng_name,native.manufacturer_eng_name);assert.deepEqual(clone(reference.extra_provider_data),native.extra_provider_data);reference.sourceRecord.extra_provider_data.unchanged.push('caller');assert.deepEqual(clone(api.reference(row).sourceRecord),native);}
 assert.equal(api.reference('missing'),null);
});

test('native TAB spelling stays in provenance while projected and visible names use one space',async()=>{
 const data=clone(DATA),native=clone(NATIVE[0]),target=data.records.find(row=>row.id===FIRST_ID);target.manufacturer_value=' 가상\t제조사 ';target.badge_value='4.0 TFSI 콰트로 아반트\t퍼포먼스';native.manufacturer_value=target.manufacturer_value;native.badge_value=target.badge_value;
 const f=fixture(rewritten(data));await f.api.ready;const row=f.api.get(FIRST_ID),reference=f.api.reference(row);assert.equal(row.make,'가상 제조사');assert.equal(row.grade,'4.0 TFSI 콰트로 아반트 퍼포먼스');assert(!/[\t\r\n]/.test(f.api.choiceLabel(row)));assert.equal(reference.badge_value,native.badge_value);assert.deepEqual(clone(reference.sourceRecord),native);
 for(const forbidden of ['\u0000','\r','\n','\b','\v','\u007f']){const broken=clone(DATA);broken.records[0].badge_value='금지'+forbidden+'문자';const rejected=fixture(rewritten(broken));await assert.rejects(rejected.api.ready);assert.equal(rejected.api.rows().length,0);}
});

test('published records stay deeply frozen but snapshots can be sorted by the caller',async()=>{
 const {api}=fixture();await api.ready;const row=api.rows()[0],copy=api.rows();copy.reverse();copy.pop();assert.equal(api.rows().length,NATIVE.length);assert.equal(api.rows()[0],row);assert(Object.isFrozen(row));assert(Object.isFrozen(row.extra_provider_data));assert.throws(()=>{row.grade='forged';},TypeError);assert.throws(()=>row.extra_provider_data.unchanged.push('forged'),{name:'TypeError'});
 assert.equal(api.get({...row,grade:'untrusted display'}),row);assert.equal(api.get({id:row.id,researchId:'bravi-'+'f'.repeat(24)}),null);assert.equal(api.get('research-'+'a'.repeat(24)),null);
});

test('manifest version, provider, count, source, size, policy and hash all bind the runtime file',async()=>{
 const bad=[m=>{m.catalogVersion='old';},m=>{m.provider='research';},m=>{m.sourceUrl='https://other.example/catalog-flat';},m=>{m.entryCount--;},m=>{m.entryCount=50001;},m=>{m.bytes++;},m=>{m.sha256='0'.repeat(64);},m=>{m.sourceSnapshotSha256='bad';},m=>{m.identity.codeFields.reverse();}];
 for(const change of bad){const manifest=clone(MANIFEST);change(manifest);const f=fixture({manifest});await assert.rejects(f.api.ready);assert.equal(f.api.rows().length,0);assert.equal(f.api.version(),null);assert.deepEqual(f.events,[]);}
 const spaced=fixture({raw:'\n'+RAW+'\n'});await assert.rejects(spaced.api.ready,{code:'CATALOG_MANIFEST_MISMATCH'});
});

test('a matching new hash cannot make structurally invalid, old, partial or conflicting data selectable',async()=>{
 const changes=[d=>{d.schemaVersion=2;},d=>{d.provider='old';},d=>{d.sourceUrl='https://other.example/catalog-flat';},d=>{d.counts.records--;},d=>{d.counts.byMarket.GLOBAL=1;},d=>{d.records.pop();},d=>{d.selectionPolicy.legacyFallback=true;},d=>{d.selectionPolicy.allProviderRowsIncluded=false;},d=>{d.identity.fiveFieldDeduplication=true;},d=>{d.records[0].manufacturer_value='';},d=>{delete d.records[0].badge_detail_code;},d=>{d.records[0].badge_eng_name=[];}];
 for(const change of changes){const data=clone(DATA);change(data);const f=fixture(rewritten(data));await assert.rejects(f.api.ready);assert.equal(f.api.rows().length,0);assert.deepEqual(f.events,[]);}
});

test('stable ID hashes are checked independently of the manifest hash',async()=>{
 const data=clone(DATA);data.records[0].id='bravi-'+'0'.repeat(24);data.records[0].researchId=data.records[0].id;data.records.sort((a,b)=>a.id.localeCompare(b.id));const f=fixture(rewritten(data));await assert.rejects(f.api.ready,{code:'CATALOG_INVALID_ID'});assert.equal(f.api.rows().length,0);
});

test('duplicate IDs, duplicate complete paths and non-deterministic row order are rejected',async()=>{
 for(const change of [d=>{d.records[1]=clone(d.records[0]);},d=>{for(const field of FIELDS)d.records[1][field]=d.records[0][field];},d=>{d.records.reverse();}]){const data=clone(DATA);change(data);const f=fixture(rewritten(data));await assert.rejects(f.api.ready);assert.equal(f.api.rows().length,0);}
});

test('parent-label consistency uses the complete ancestry and allows provider child-code reuse',async()=>{
 const valid=fixture();await valid.api.ready;assert(valid.api.rows().some(row=>row.manufacturer_code==='002'&&row.model_group_code==='001'));
 const data=clone(DATA),target=data.records.find(row=>row.manufacturer_code==='001'&&row.model_code==='084');target.model_group_value='conflicting same-parent label';const f=fixture(rewritten(data));await assert.rejects(f.api.ready,{code:'CATALOG_CONFLICTING_NAME'});assert.equal(f.api.rows().length,0);
});

test('server verification accepts only matching metadata and does not require or re-download entries',async()=>{
 const f=fixture();await f.api.ready;const result=await f.api.refreshFromServer(async()=>metadata(),'session-1');assert.deepEqual(clone(result),{datasetVersion:VERSION,manifestSha256:hash(RAW),entryCount:NATIVE.length,source:'server-verified'});assert.equal(f.requests.length,2);
 for(const value of [metadata({dataset_version:'old'}),metadata({manifest_sha256:'0'.repeat(64)}),metadata({entry_count:NATIVE.length-1}),metadata({entries:[]})])await assert.rejects(f.api.refreshFromServer(async()=>value,'bad-'+JSON.stringify(value)),{code:'CATALOG_SERVER_MISMATCH'});
 assert.equal(f.api.rows().length,NATIVE.length);
});

test('metadata lookups coalesce by context, cache successes, isolate sessions and retry failures',async()=>{
 const {api}=fixture();await api.ready;const gate=deferred();let readsA=0,readsB=0;const first=api.refreshFromServer(async()=>{readsA++;return gate.promise;},'A');assert.equal(api.refreshFromServer(async()=>{throw Error('duplicate');},'A'),first);await api.refreshFromServer(async()=>{readsB++;return metadata();},'B');gate.resolve(metadata());await first;await api.refreshFromServer(async()=>{throw Error('cached');},'A');assert.equal(readsA,1);assert.equal(readsB,1);
 let tries=0;await assert.rejects(api.refreshFromServer(async()=>{tries++;throw Error('offline');},'A-new'));await api.refreshFromServer(async()=>{tries++;return metadata();},'A-new');assert.equal(tries,2);await assert.rejects(api.refreshFromServer(null),{code:'CATALOG_INVALID_READER'});await assert.rejects(api.refreshFromServer(async()=>metadata(),''),{code:'CATALOG_INVALID_CONTEXT'});
});

test('a failed manifest stays failed until a new action; concurrent retries share one complete attempt',async()=>{
 let attempts=0;const gate=deferred(),f=fixture({fetch:async url=>{if(url.includes('.manifest.json')){if(++attempts===1)throw Error('offline');return {ok:true,text:async()=>JSON.stringify(MANIFEST)};}return gate.promise;}});const first=f.api.ready;await assert.rejects(first,{code:'CATALOG_LOAD_FAILED'});assert.equal(f.api.ready,first);assert.equal(attempts,1);assert.equal(f.api.rows().length,0);
 const retry=f.api.load();assert.equal(f.api.load(),retry);assert.notEqual(retry,first);gate.resolve(sourceDocument());await retry;assert.equal(attempts,2);assert.equal(f.api.rows().length,NATIVE.length);assert.equal(f.api.load(),retry);assert.equal(f.events.length,1);
});

test('a failed raw fetch publishes nothing and a later first-use attempt can recover',async()=>{
 let rawAttempts=0;const f=fixture({fetch:async url=>url.includes('.manifest.json')?{ok:true,text:async()=>JSON.stringify(MANIFEST)}:++rawAttempts===1?{ok:false,text:async()=>'{}'}:sourceDocument()});await assert.rejects(f.api.ready,{code:'CATALOG_LOAD_FAILED'});assert.equal(f.api.rows().length,0);assert.equal(f.api.manifestSha256(),null);assert.deepEqual(f.events,[]);await f.api.load();assert.equal(rawAttempts,2);assert.equal(f.requests.length,4);assert.equal(f.api.rows().length,NATIVE.length);
});

test('metadata verification can recover failed readiness while sharing the same retry fetch',async()=>{
 let first=true;const f=fixture({fetch:async url=>{if(first){first=false;throw Error('offline');}return {ok:true,text:async()=>url.includes('.manifest.json')?JSON.stringify(MANIFEST):RAW};}});await assert.rejects(f.api.ready);let reads=0;const a=f.api.refreshFromServer(async()=>{reads++;return metadata();},'retry');const b=f.api.refreshFromServer(async()=>{throw Error('duplicate');},'retry');assert.equal(a,b);await a;assert.equal(reads,1);assert.equal(f.requests.length,3);
});

test('missing WebCrypto fails closed before any source is published',async()=>{
 const f=fixture({crypto:{}});await assert.rejects(f.api.ready,{code:'CATALOG_INTEGRITY_UNAVAILABLE'});assert.equal(f.api.rows().length,0);assert.equal(f.requests.length,0);assert.deepEqual(f.events,[]);
});

const realRuntime=path.join(ROOT,'assets/vehicle-catalog.json'),realManifest=path.join(ROOT,'assets/vehicle-catalog.manifest.json');
test('the complete native 14797-row asset validates with exact manifest bytes and preserves original TAB provenance', {skip:!existsSync(realManifest)}, async t=>{
 const raw=readFileSync(realRuntime,'utf8'),manifest=JSON.parse(readFileSync(realManifest,'utf8')),document=JSON.parse(raw);
 assert.equal(manifest.catalogVersion,VERSION);assert.equal(manifest.provider,PROVIDER);assert.equal(manifest.entryCount,14797);assert.equal(manifest.bytes,Buffer.byteLength(raw));assert.equal(manifest.sha256,hash(raw));assert.equal(document.records.length,14797);
 const snapshotPath=process.env.SNOTE_BRAVI_SOURCE_SNAPSHOT,nativeById=new Map();
 if(snapshotPath){const bytes=readFileSync(snapshotPath);assert.equal(hash(bytes),manifest.sourceSnapshotSha256);const source=JSON.parse(bytes.toString('utf8')),pages=source.pages||[source];assert.equal(source.total,14797);for(const page of pages)for(const item of page.items){const id=ID_OF(item);assert(!nativeById.has(id));nativeById.set(id,item);}assert.equal(nativeById.size,14797);}
 const start=performance.now(),f=fixture({raw,manifest});await f.api.ready;const elapsed=performance.now()-start,rows=f.api.rows();
 assert.equal(rows.length,14797);assert.equal(new Set(rows.map(row=>row.id)).size,14797);assert.equal(new Set(rows.map(row=>row.manufacturer_code)).size,77);assert.equal(rows.filter(row=>row.listing_count===0).length,7244);assert.equal(f.api.manifestSha256(),manifest.sha256);assert.equal(f.requests.length,2);
 const rawById=new Map(document.records.map(row=>[row.id,row]));for(const row of rows){const original=nativeById.get(row.id)||Object.fromEntries(Object.entries(rawById.get(row.id)).filter(([key])=>!['id','researchId'].includes(key))),reference=f.api.reference(row);assert.deepEqual(clone(reference.sourceRecord),original);assert(!/[\t\r\n]/.test(row.make+row.group+row.model+row.grade+row.subgrade+f.api.choiceLabel(row)));}
 const tabs=rows.filter(row=>typeof row.badge_value==='string'&&row.badge_value.includes('\t'));assert.equal(tabs.length,1);const reference=f.api.reference(tabs[0]);assert(reference.sourceRecord.badge_value.includes('\t'));assert.equal(tabs[0].grade,'4.0 TFSI 콰트로 아반트 퍼포먼스');assert.equal(f.events.length,1);
 t.diagnostic(JSON.stringify({records:rows.length,rawBytes:Buffer.byteLength(raw),manifestSha256:manifest.sha256,sourceSnapshotChecked:!!snapshotPath,localVmModuleValidationMs:Number(elapsed.toFixed(2)),networkTimingMeasured:false}));
});
