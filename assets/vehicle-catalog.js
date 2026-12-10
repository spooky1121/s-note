/* Bravi's complete catalog is checked before exposing any selectable row. */
(function(root){'use strict';
 if(root.SnoteVehicleCatalog)return;
 const VERSION='bravi-20261210-v1',PROVIDER='bravi_encar_api',SOURCE='https://api2.bravi.co.kr/catalog-flat';
 const URL='./assets/vehicle-catalog.json?v='+VERSION,MANIFEST='./assets/vehicle-catalog.manifest.json?v='+VERSION;
 const ID=/^bravi-[a-f0-9]{24}$/,HEX=/^[a-f0-9]{64}$/,CODE=/^[A-Za-z0-9._:-]{1,80}$/,MAX_RECORDS=50000,MAX_BYTES=268435456;
 const CODE_FIELDS=Object.freeze(['manufacturer_code','model_group_code','model_code','badge_group_code','badge_code','badge_detail_code']);
 const VALUE_FIELDS=Object.freeze(CODE_FIELDS.map(field=>field.replace('_code','_value')));
 let list=Object.freeze([]),byId=new Map(),rawById=new Map(),labels=new Map(),datasetVersion=null,manifestHash=null;
 const pendingKeys=new Map(),verifiedKeys=new Map(),pendingFunctions=new WeakMap(),verifiedFunctions=new WeakMap();
 const invalid=code=>Object.assign(new Error(code),{code});
 const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&Object.prototype.toString.call(value)==='[object Object]';
 const integer=(value,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(value)&&value>=min&&value<=max;
 const clone=value=>JSON.parse(JSON.stringify(value));
 function freeze(value){if(value&&typeof value==='object'&&!Object.isFrozen(value)){for(const item of Object.values(value))freeze(item);Object.freeze(value);}return value;}
 function safe(value,depth=0){
  if(depth>64)throw invalid('CATALOG_INVALID_DATA');
  if(value===null||typeof value==='boolean')return;
  if(typeof value==='string'){if(Array.from(value).length>16384||Array.from(value).some(c=>c.length===1&&/[\ud800-\udfff]/.test(c)))throw invalid('CATALOG_INVALID_DATA');return;}
  if(typeof value==='number'){if(!Number.isFinite(value)||Number.isInteger(value)&&!Number.isSafeInteger(value))throw invalid('CATALOG_INVALID_DATA');return;}
  if(Array.isArray(value)){for(const item of value)safe(item,depth+1);return;}
  if(object(value)){for(const [key,item] of Object.entries(value)){safe(key,depth+1);safe(item,depth+1);}return;}
  throw invalid('CATALOG_INVALID_DATA');
 }
 function display(value){return typeof value==='string'?value.replace(/\s+/gu,' ').trim():'';}
 function label(value){return typeof value==='string'&&display(value).length>0&&Array.from(value).length<=2048&&!/[\u0000-\u0008\u000a-\u001f\u007f-\u009f]/.test(value);}
 function identity(data){return object(data)&&data.idEqualsResearchId===true&&data.fiveFieldDeduplication===false&&data.idAlgorithm==='sha256:first24'&&data.codeTupleEncoding==='json-array-utf8'&&Array.isArray(data.codeFields)&&JSON.stringify(data.codeFields)===JSON.stringify(CODE_FIELDS);}
 function checkManifest(data){
  if(!object(data)||data.schemaVersion!==1||data.catalogVersion!==VERSION||data.provider!==PROVIDER||data.sourceUrl!==SOURCE||!integer(data.entryCount,1,MAX_RECORDS)||!integer(data.bytes,1,MAX_BYTES)||!HEX.test(data.sha256||'')||!HEX.test(data.sourceSnapshotSha256||'')||!integer(data.sourcePageCount,1,MAX_RECORDS)||!identity(data.identity))throw invalid('CATALOG_MANIFEST_INVALID');
  return data;
 }
 function checkRow(row){
  if(!object(row)||typeof row.id!=='string'||!ID.test(row.id)||row.id!==row.researchId)throw invalid('CATALOG_INVALID_ID');
  for(let i=0;i<CODE_FIELDS.length;i++){
   const codeKey=CODE_FIELDS[i],valueKey=VALUE_FIELDS[i];if(!Object.hasOwn(row,codeKey)||!Object.hasOwn(row,valueKey))throw invalid('CATALOG_INVALID_DATA');
   const code=row[codeKey],value=row[valueKey];if(i>=3&&code===null&&value===null)continue;
   if(typeof code!=='string'||!CODE.test(code)||!label(value))throw invalid('CATALOG_INVALID_DATA');
  }
  for(const [key,value] of Object.entries(row))if(key.endsWith('_eng_name')&&value!==null&&typeof value!=='string')throw invalid('CATALOG_INVALID_DATA');
  if(Object.hasOwn(row,'listing_count')&&row.listing_count!==null&&!integer(row.listing_count))throw invalid('CATALOG_INVALID_DATA');
  safe(row);return row;
 }
 function checkDocument(data,manifest){
  if(!object(data)||data.schemaVersion!==1||data.catalogVersion!==VERSION||data.provider!==PROVIDER||data.sourceUrl!==SOURCE||!object(data.counts)||data.counts.records!==manifest.entryCount||!object(data.counts.byMarket)||Object.keys(data.counts.byMarket).length!==1||data.counts.byMarket.KR!==manifest.entryCount||!Array.isArray(data.records)||data.records.length!==manifest.entryCount)throw invalid('CATALOG_INVALID_DATA');
  if(data.selectionPolicy?.mode!=='replace_legacy_catalog'||data.selectionPolicy.allProviderRowsIncluded!==true||data.selectionPolicy.legacyFallback!==false||data.recordFilteringApplied!==false||!identity(data.identity))throw invalid('CATALOG_INVALID_DATA');
  const seen=new Set(),tuples=new Set(),parentNames=new Map();let previous='';
  for(const row of data.records){
   checkRow(row);if(seen.has(row.id))throw invalid('CATALOG_DUPLICATE_ID');if(previous&&row.id<=previous)throw invalid('CATALOG_INVALID_ORDER');previous=row.id;seen.add(row.id);
   const codes=CODE_FIELDS.map(field=>row[field]),tuple=JSON.stringify(codes);if(tuples.has(tuple))throw invalid('CATALOG_DUPLICATE_IDENTITY');tuples.add(tuple);
   for(let i=0;i<VALUE_FIELDS.length;i++){const value=row[VALUE_FIELDS[i]];if(value===null)continue;const parent=JSON.stringify(codes.slice(0,i+1));if(parentNames.has(parent)&&parentNames.get(parent)!==display(value))throw invalid('CATALOG_CONFLICTING_NAME');parentNames.set(parent,display(value));}
  }
  return data;
 }
 async function sha256(bytes){const hash=await root.crypto.subtle.digest('SHA-256',bytes);return Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');}
 async function checkIds(records,encoder){
  // Batches bound outstanding WebCrypto work for larger provider snapshots.
  for(let start=0;start<records.length;start+=128)await Promise.all(records.slice(start,start+128).map(async row=>{const tuple=JSON.stringify(CODE_FIELDS.map(field=>row[field])),id='bravi-'+(await sha256(encoder.encode(tuple))).slice(0,24);if(row.id!==id)throw invalid('CATALOG_INVALID_ID');}));
 }
 function project(row){return freeze({...row,make:display(row.manufacturer_value),group:display(row.model_group_value),model:display(row.model_value),grade:display(row.badge_value),subgrade:display(row.badge_detail_value),market:'KR',source:PROVIDER,sourceId:row.id,sourceUrl:SOURCE,verification:'provider_catalog'});}
 function choiceLabels(rows){
  const out=new Map(),collisions=new Map();
  for(const row of rows){const parts=[row.badge_group_value,row.badge_value,row.badge_detail_value].map(display).filter(Boolean);const label=parts.length?parts.join(' · '):'트림명 미기재',key=JSON.stringify([row.make,row.group,row.model,label]);out.set(row.id,label);if(!collisions.has(key))collisions.set(key,[]);collisions.get(key).push(row.id);}
  // Keep equal-name provider classifications distinct without exposing codes.
  for(const ids of collisions.values())if(ids.length>1)ids.forEach((id,index)=>out.set(id,out.get(id)+' · 동일명 분류 '+(index+1)));
  return out;
 }
 function record(value){const id=typeof value==='string'?value:object(value)?value.id||value.researchId:null;if(object(value)&&value.id&&value.researchId&&value.id!==value.researchId)return null;return typeof id==='string'?byId.get(id)||null:null;}
 function reference(value){
  const row=record(value);if(!row)return null;const raw=rawById.get(row.id),native=Object.fromEntries(Object.entries(raw).filter(([key])=>key!=='id'&&key!=='researchId'));
  return {...clone(raw),datasetVersion,provider:PROVIDER,sourceUrl:SOURCE,researchId:row.id,make:row.make,group:row.group,model:row.model,grade:row.grade,subgrade:row.subgrade,market:'KR',sourceRecord:clone(native)};
 }
 async function read(url){const response=await root.fetch(url,{credentials:'same-origin',cache:'no-cache',headers:{Accept:'application/json'}});if(!response?.ok)throw invalid('CATALOG_LOAD_FAILED');return response.text();}
 async function load(){
  try{
   if(!root.crypto?.subtle||typeof root.TextEncoder!=='function')throw invalid('CATALOG_INTEGRITY_UNAVAILABLE');
   const manifestText=await read(MANIFEST);if(manifestText.length>65536)throw invalid('CATALOG_MANIFEST_INVALID');const manifest=checkManifest(JSON.parse(manifestText)),raw=await read(URL),encoder=new root.TextEncoder(),bytes=encoder.encode(raw);
   if(bytes.byteLength!==manifest.bytes||(await sha256(bytes))!==manifest.sha256)throw invalid('CATALOG_MANIFEST_MISMATCH');
   const data=checkDocument(JSON.parse(raw),manifest);await checkIds(data.records,encoder);
   const originals=freeze(data.records),next=freeze(originals.map(project));rawById=new Map(originals.map(row=>[row.id,row]));byId=new Map(next.map(row=>[row.id,row]));list=next;labels=choiceLabels(next);datasetVersion=data.catalogVersion;manifestHash=manifest.sha256;
   if(root.document?.dispatchEvent&&typeof root.CustomEvent==='function')root.document.dispatchEvent(new root.CustomEvent('snote:catalog-ready',{detail:freeze({datasetVersion,version:datasetVersion,entryCount:list.length,manifestSha256:manifestHash})}));
   return api;
  }catch(error){if(error?.code)throw error;throw invalid('CATALOG_LOAD_FAILED');}
 }
 function checkServer(data){
  const fields=['dataset_version','manifest_sha256','entry_count'];
  if(!object(data)||Object.keys(data).length!==fields.length||Object.keys(data).some(field=>!fields.includes(field))||data.dataset_version!==datasetVersion||data.manifest_sha256!==manifestHash||!HEX.test(data.manifest_sha256||'')||data.entry_count!==list.length)throw invalid('CATALOG_SERVER_MISMATCH');
  return freeze({datasetVersion,manifestSha256:manifestHash,entryCount:list.length,source:'server-verified'});
 }
 function refreshFromServer(readFn,contextKey){
  if(typeof readFn!=='function')return Promise.reject(invalid('CATALOG_INVALID_READER'));
  const keyed=contextKey!==undefined&&contextKey!==null;if(keyed&&(typeof contextKey!=='string'||!contextKey))return Promise.reject(invalid('CATALOG_INVALID_CONTEXT'));
  const key=keyed?contextKey:readFn,pending=keyed?pendingKeys:pendingFunctions,verified=keyed?verifiedKeys:verifiedFunctions;
  if(verified.has(key))return Promise.resolve(verified.get(key));if(pending.has(key))return pending.get(key);
  const task=ensureReady().then(async()=>checkServer(await readFn()));pending.set(key,task);task.then(result=>{pending.delete(key);verified.set(key,result);if(keyed&&verifiedKeys.size>32)verifiedKeys.delete(verifiedKeys.keys().next().value);},()=>pending.delete(key));return task;
 }
 let ready=null,loadFailed=false;
 function ensureReady(){if(ready&&!loadFailed)return ready;loadFailed=false;const task=load().catch(error=>{if(ready===task)loadFailed=true;throw error;});ready=task;task.catch(()=>{});return task;}
 const api={rows:()=>list.slice(),get:record,record,version:()=>datasetVersion,manifestSha256:()=>manifestHash,choiceLabel:value=>{const row=record(value);return row?labels.get(row.id):'';},reference,refreshFromServer,load:ensureReady};
 Object.defineProperty(api,'ready',{enumerable:true,get:()=>ready});root.SnoteVehicleCatalog=Object.freeze(api);ensureReady();
})(typeof window!=='undefined'?window:globalThis);
