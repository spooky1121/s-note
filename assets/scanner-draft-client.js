/* Unsaved scanner analysis stays in memory; only an explicit save uploads originals. */
(function(root,factory){'use strict';const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;else root.SnoteScannerDraft=api;})(typeof window==='object'?window:globalThis,function(root){
 'use strict';
 const MAX=5*1024*1024,TTL=30*60*1000,NIL='00000000-0000-0000-0000-000000000000';
 const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
 const LABELS=Object.freeze({registration:'자동차 등록증','performance-1':'자동차 성능지 1장','performance-2':'자동차 성능지 2장',unclassified:'미분류'});
 const TYPES=new Set(['image/jpeg','image/png','image/webp']);
 const PLATE=/^(?:(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)\d{1,3}|\d{2,3})[가나다라마거너더러머버서어저고노도로모보소오조구누두루무부수우주아바사자배하허호]\d{4}$/;
 const ANALYSIS=['documentType','label','rotation','orientation','needsReview','plate','plateNeedsReview','plateStatus'];
 const fail=(code,uncertain)=>Object.assign(Error(code),{code,...(typeof uncertain==='boolean'?{uncertain}:{})});
 const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
 const exact=(value,keys)=>plain(value)&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
 const uuid=value=>typeof value==='string'&&UUID.test(value)&&value.toLowerCase()!==NIL;
 const filename=value=>typeof value==='string'&&!!value.trim()&&Array.from(value).length<=180&&!/[\\/\u0000-\u001f\u007f]/.test(value);
 function timestamp(value){if(typeof value!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?Z$/.test(value)||value.startsWith('0000')||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,19)!==value.slice(0,19))throw fail('SCANNER_INVALID_RESPONSE');return value;}
 function analysis(value){
  if(!exact(value,ANALYSIS)||!Object.hasOwn(LABELS,value.documentType)||value.label!==LABELS[value.documentType]||![0,90,180,270].includes(value.rotation)||!['portrait','landscape','square','unknown'].includes(value.orientation)||typeof value.needsReview!=='boolean'||typeof value.plateNeedsReview!=='boolean'||!['pending','ready','review','error','not-applicable'].includes(value.plateStatus)||!(value.plate===null||typeof value.plate==='string'&&PLATE.test(value.plate)))throw fail('SCANNER_INVALID_RESPONSE');
  if(value.documentType==='unclassified'){
   if(value.plate!==null||value.plateNeedsReview||value.plateStatus!=='not-applicable')throw fail('SCANNER_INVALID_RESPONSE');
  }else if(value.plateStatus==='ready'){
   if(!value.plate||value.plateNeedsReview||value.needsReview||value.orientation==='unknown')throw fail('SCANNER_INVALID_RESPONSE');
  }else if(value.plate!==null||!value.plateNeedsReview||!['pending','review','error'].includes(value.plateStatus)||value.plateStatus==='pending'&&value.documentType!=='registration')throw fail('SCANNER_INVALID_RESPONSE');
  return Object.freeze(Object.fromEntries(ANALYSIS.map(key=>[key,value[key]])));
 }
 function source(value){
  if(!exact(value,['sha256','width','height','mimeType'])||typeof value.sha256!=='string'||!/^[a-f0-9]{64}$/.test(value.sha256)||!Number.isSafeInteger(value.width)||!Number.isSafeInteger(value.height)||value.width<1||value.height<1||value.width>16384||value.height>16384||value.width*value.height>40000000||!TYPES.has(value.mimeType))throw fail('SCANNER_INVALID_RESPONSE');
  return Object.freeze({sha256:value.sha256,width:value.width,height:value.height,mimeType:value.mimeType});
 }
 // Raw container dimensions match the server, including photos with EXIF rotation.
 // The server remains responsible for complete container validation and decoding.
 function imageSize(bytes,type){
  const ascii=(at,text)=>Array.from(text).every((char,n)=>bytes[at+n]===char.charCodeAt(0));
  const be16=at=>bytes[at]*256+bytes[at+1],le16=at=>bytes[at]+bytes[at+1]*256;
  const be32=at=>(bytes[at]*16777216+bytes[at+1]*65536+bytes[at+2]*256+bytes[at+3])>>>0;
  const le24=at=>bytes[at]+bytes[at+1]*256+bytes[at+2]*65536;
  const le32=at=>(le24(at)+bytes[at+3]*16777216)>>>0;
  let width,height;
  if(type==='image/png'&&bytes.length>=33&&[137,80,78,71,13,10,26,10].every((v,n)=>bytes[n]===v)&&be32(8)===13&&ascii(12,'IHDR')){width=be32(16);height=be32(20);}
  else if(type==='image/jpeg'&&bytes[0]===255&&bytes[1]===216){
   let at=2,count=0;
   while(at+4<=bytes.length&&++count<=65536){if(bytes[at++]!==255)break;while(bytes[at]===255)at++;const marker=bytes[at++];if([0,216,217,218].includes(marker)||marker>=208&&marker<=215)break;const length=be16(at);if(length<2||at+length>bytes.length)break;if([192,193,194].includes(marker)&&length>=8){height=be16(at+3);width=be16(at+5);break;}at+=length;}
  }else if(type==='image/webp'&&bytes.length>=26&&ascii(0,'RIFF')&&ascii(8,'WEBP')&&le32(4)===bytes.length-8){
   let at=12,count=0;
   while(at+8<=bytes.length&&++count<=1024){const size=le32(at+4),start=at+8;if(start+size>bytes.length)break;if(ascii(at,'VP8X')&&size===10){width=le24(start+4)+1;height=le24(start+7)+1;break;}if(ascii(at,'VP8 ')&&size>=10&&[157,1,42].every((v,n)=>bytes[start+3+n]===v)){width=le16(start+6)&16383;height=le16(start+8)&16383;break;}if(ascii(at,'VP8L')&&size>=5&&bytes[start]===47){const n=le32(start+1);width=(n&16383)+1;height=(n>>>14&16383)+1;break;}at=start+size+(size&1);}
  }
  if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||width>16384||height>16384||width*height>40000000)throw fail('SCANNER_INVALID_IMAGE');return {width,height};
 }
 function create(options={}){
  const records=new WeakMap(),crypto=options.crypto||root.crypto,now=options.now||(()=>Date.now());
  const bridgeFor=()=>options.bridge||root.snoteScannerBridge;
  function guard(context,current,bridge,scope){
   let valid=false;try{valid=plain(context)&&typeof context.key==='string'&&!!context.key&&uuid(context.companyId)&&context.key===scope.key&&context.companyId===scope.companyId&&context.userId===scope.userId&&bridgeFor()===bridge&&typeof bridge?.current==='function'&&bridge.current(context)===true&&current()===true;}catch{}
   if(!valid)throw fail('SCANNER_CONTEXT_CHANGED',false);
  }
  function prepare(context,value,current){
   const bridge=bridgeFor(),scope={key:context?.key,companyId:context?.companyId,userId:context?.userId},check=()=>guard(context,current,bridge,scope);check();
   if(!plain(value)||!uuid(value.id)||!(value.file instanceof root.Blob)||!filename(value.file.name)||!TYPES.has(value.file.type)||value.file.size<1||value.file.size>MAX)throw fail('SCANNER_INVALID_INPUT',false);
   return {bridge,scope,check,id:value.id.toLowerCase(),file:value.file};
  }
  async function wait(check,work){check();try{return await work();}finally{check();}}
  async function fingerprint(file,check){
   if(!crypto?.subtle||typeof file.arrayBuffer!=='function')throw fail('SETUP_REQUIRED');
   const buffer=await wait(check,()=>file.arrayBuffer());check();if(buffer.byteLength!==file.size)throw fail('SCANNER_INVALID_IMAGE');
   const size=imageSize(new Uint8Array(buffer),file.type),digest=await wait(check,()=>crypto.subtle.digest('SHA-256',buffer));check();
   return Object.freeze({sha256:Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join(''),...size,mimeType:file.type});
  }
  function validate(value,state,expected){
   if(!exact(value,['ok','requestId','source','analysis','proof','expiresAt'])||value.ok!==true||value.requestId!==state.id||typeof value.proof!=='string'||value.proof.length<3||value.proof.length>4096||!/^[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+$/.test(value.proof))throw fail('SCANNER_INVALID_RESPONSE');
   const actual=source(value.source);if(Object.keys(expected).some(key=>actual[key]!==expected[key]))throw fail('SCANNER_INVALID_RESPONSE');
   const expiresAt=timestamp(value.expiresAt),expiry=Date.parse(expiresAt);if(expiry<=now()||expiry>now()+TTL+30000)throw fail('DRAFT_EXPIRED');
   const result=Object.freeze({ok:true,requestId:state.id,source:actual,analysis:analysis(value.analysis),proof:value.proof,expiresAt});
   records.set(result,{context:state.context,file:state.file,scope:state.scope,id:state.id,source:actual});return result;
  }
  function known(result,state){
   const record=plain(result)&&records.get(result);if(!record||record.context!==state.context||record.file!==state.file||record.id!==state.id||record.scope.key!==state.scope.key||record.scope.companyId!==state.scope.companyId||record.scope.userId!==state.scope.userId)throw fail('SCANNER_INVALID_INPUT',false);
   if(Date.parse(result.expiresAt)<=now())throw fail('DRAFT_EXPIRED',false);return record;
  }
  function pending(result,state){const next=Object.freeze({...result,notice:'SCANNER_REGISTRATION_RETRY'});records.set(next,records.get(result));return next;}
  async function analyze(context,value,current=()=>true){
   const state={...prepare(context,value,current),context},check=state.check;let result;
   if(value.result!==null&&value.result!==undefined){known(value.result,state);result=value.result;}
   else{const previousProof=value.previousProof,previousSourceSha256=value.previousSourceSha256;if(previousProof!==undefined&&(typeof previousProof!=='string'||previousProof.length<3||previousProof.length>4096||!/^[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+$/.test(previousProof))||previousSourceSha256!==undefined&&(previousProof===undefined||typeof previousSourceSha256!=='string'||!/^[a-f0-9]{64}$/.test(previousSourceSha256)))throw fail('SCANNER_INVALID_INPUT',false);const original=await fingerprint(state.file,check);check();const parent=previousProof!==undefined&&previousSourceSha256!==original.sha256?previousProof:undefined;if(typeof state.bridge.draft!=='function')throw fail('SETUP_REQUIRED');const response=await wait(check,()=>state.bridge.draft(context,{phase:'analyze',requestId:state.id,file:state.file,...(parent!==undefined?{previousProof:parent}:{})},current));check();result=validate(response,state,original);}
   if(result.analysis.documentType!=='registration'||result.analysis.plateStatus!=='pending'||result.analysis.orientation==='unknown'||result.analysis.needsReview)return result;
   try{
    const image=options.image||root.SnoteScannerImage;if(typeof image?.header!=='function')throw fail('SETUP_REQUIRED');
    const crop=await wait(check,()=>image.header(state.file,result.analysis.rotation,()=>{try{check();return true;}catch{return false;}}));check();
    if(!(crop instanceof root.Blob)||crop.type!=='image/jpeg'||crop.size<1||crop.size>MAX)throw fail('SCANNER_INVALID_IMAGE');
    const response=await wait(check,()=>state.bridge.draft(context,{phase:'registration',requestId:state.id,file:crop,proof:result.proof},current));check();
    const next=validate(response,state,result.source);
    if(['documentType','label','rotation','orientation','needsReview'].some(key=>next.analysis[key]!==result.analysis[key])||!['ready','review','error'].includes(next.analysis.plateStatus))throw fail('SCANNER_INVALID_RESPONSE');return next;
   }catch(error){check();if(['SCANNER_CONTEXT_CHANGED','FORBIDDEN','UNAUTHORIZED','AUTH_REQUIRED','42501','DRAFT_EXPIRED'].includes(error?.code))throw error;return pending(result,state);}
  }
  function savedAnalysis(value,item){
   if(!exact(value,[...ANALYSIS,'filename']))throw fail('SCANNER_INVALID_RESPONSE');
   const parser=options.analysis||root.SnoteScannerAnalysis?.analysis;
   const supported=['registration','performance-1','performance-2'].includes(value.documentType),legacy=['performance-1','performance-2'].includes(value.documentType)&&value.plateStatus==='not-applicable',input={...value};delete input.filename;
   if(!supported||legacy){if(value.plate!==null||value.plateNeedsReview||value.plateStatus!=='not-applicable'||value.filename!==null)throw fail('SCANNER_INVALID_RESPONSE');input.plateNeedsReview=value.documentType!=='unclassified';input.plateStatus=value.documentType==='unclassified'?'not-applicable':'review';}
   analysis(input);
   if(supported&&value.plateStatus==='ready'){
    if(typeof value.filename!=='string')throw fail('SCANNER_INVALID_RESPONSE');
    const old=value.documentType==='registration'&&new RegExp('^스캔-\\d{8}자동차등록증'+value.plate+'\\.jpg$').test(value.filename);
    const date=old?value.filename.slice(3,7)+'-'+value.filename.slice(7,9)+'-'+value.filename.slice(9,11):value.filename.match(/\(스캔(\d{4}-\d{2}-\d{2})\)\.(?:jpg|png|webp)$/)?.[1];
    if(!date||!Number.isFinite(Date.parse(date+'T00:00:00Z'))||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date)throw fail('SCANNER_INVALID_RESPONSE');
    if(!old){const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(item.createdAt)).map(p=>[p.type,p.value])),stamp=parts.year+'-'+parts.month+'-'+parts.day,extension={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[item.mimeType],title={registration:'자동차등록증','performance-1':'성능기록부 1장','performance-2':'성능기록부 2장'}[value.documentType];if(value.filename!==title+value.plate+'(스캔'+stamp+').'+extension)throw fail('SCANNER_INVALID_RESPONSE');}
   }else if(value.filename!==null)throw fail('SCANNER_INVALID_RESPONSE');
   return typeof parser==='function'?parser(value):Object.freeze({...Object.fromEntries(ANALYSIS.map(key=>[key,value[key]])),filename:value.filename});
  }
  function ack(value,state,fallback){
   const required=['ok','companyId','item','duplicate'],allowed=[...required,'analysis','linkage'];
   if(!plain(value)||Object.keys(value).some(key=>!allowed.includes(key))||required.some(key=>!Object.hasOwn(value,key))||value.ok!==true||value.companyId!==state.scope.companyId||typeof value.duplicate!=='boolean'||!exact(value.item,['id','revision','filename','mimeType','size','createdAt','updatedAt']))throw fail('SCANNER_INVALID_RESPONSE',true);
   const item=value.item;if(!uuid(item.id)||item.revision!==1||item.filename!==state.file.name||item.mimeType!==state.file.type||item.size!==state.file.size)throw fail('SCANNER_INVALID_RESPONSE',true);
   const createdAt=timestamp(item.createdAt),updatedAt=timestamp(item.updatedAt),timeKey=v=>v.slice(0,19)+'.'+(v.match(/\.(\d+)Z$/)?.[1]||'').padEnd(6,'0');if(timeKey(updatedAt)<timeKey(createdAt))throw fail('SCANNER_INVALID_RESPONSE',true);
   let linkage={status:'error'};
   if(!fallback||Object.hasOwn(value,'linkage')){
    if(!plain(value.linkage)||Object.keys(value.linkage).some(key=>!['status','group'].includes(key))||!['linked','existing','unmatched','ambiguous','review','not-applicable','error'].includes(value.linkage.status)||Object.hasOwn(value.linkage,'group')&&!['registration','inspection1','inspection2'].includes(value.linkage.group))throw fail('SCANNER_INVALID_RESPONSE',true);
    if(!fallback)linkage={status:value.linkage.status,...(Object.hasOwn(value.linkage,'group')?{group:value.linkage.group}:{})};
   }
   return Object.freeze({ok:true,item:Object.freeze({...item,id:item.id.toLowerCase(),createdAt,updatedAt}),duplicate:value.duplicate,...(Object.hasOwn(value,'analysis')?{analysis:savedAnalysis(value.analysis,item)}:{}),linkage:Object.freeze(linkage)});
  }
  async function save(context,value,current=()=>true){
   const state={...prepare(context,value,current),context},check=state.check,fallback=value.result===null;
   if(!fallback){const bound=known(value.result,state),original=await fingerprint(state.file,check);check();if(Object.keys(original).some(key=>original[key]!==bound.source[key]))throw fail('SCANNER_INVALID_INPUT',false);known(value.result,state);}
   const method=fallback?'upload':'saveDraft';if(typeof state.bridge[method]!=='function')throw fail('SETUP_REQUIRED',false);
   const payload={requestId:state.id,file:state.file,...(!fallback?{proof:value.result.proof}:{})};
   const response=await wait(check,()=>state.bridge[method](context,payload,current));check();return ack(response,state,fallback);
  }
  return Object.freeze({analyze,save});
 }
 const client=create();return Object.freeze({create,analyze:client.analyze,save:client.save});
});
