/* Explicit local credential prefill. Auth/session and idle policy live elsewhere. */
(function(root){
 'use strict';
 if(root.SnoteLoginAutofill)return;
 const VERSION=1,DATABASE='snote-login-autofill',STORE='credentials',MAX_BYTES=32768,DEADLINE=2000;
 const queues=new Map(),own=(value,key)=>Object.prototype.hasOwnProperty.call(value,key);
 function fields(value){
  try{
   if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==2||!own(value,'email')||!own(value,'password'))return false;
   return typeof value.email==='string'&&value.email.length>0&&value.email.length<=320&&value.email.trim()===value.email&&!/[\s\u0000-\u001f\u007f]/u.test(value.email)&&typeof value.password==='string'&&value.password.length>0&&value.password.length<=4096;
  }catch{return false;}
 }
 function supported(){try{return root.isSecureContext!==false&&!!root.location?.origin&&root.location.origin!=='null'&&!!root.indexedDB&&!!root.crypto?.subtle&&typeof root.crypto.getRandomValues==='function'&&typeof root.CryptoKey==='function';}catch{return false;}}
 function secretKey(key){try{return key instanceof root.CryptoKey&&key.type==='secret'&&key.extractable===false&&key.algorithm?.name==='AES-GCM'&&key.algorithm.length===256&&key.usages.length===2&&key.usages.includes('encrypt')&&key.usages.includes('decrypt');}catch{return false;}}
 function record(value,project){
  return !!value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===5&&['version','project','key','iv','cipher'].every(key=>own(value,key))&&value.version===VERSION&&value.project===project&&secretKey(value.key)&&value.iv instanceof Uint8Array&&value.iv.byteLength===12&&value.cipher instanceof Uint8Array&&value.cipher.byteLength>=16&&value.cipher.byteLength<=MAX_BYTES+16;
 }
 function open(){
  return new Promise(resolve=>{
   let request,done=false;const timer=root.setTimeout(()=>finish(null),DEADLINE);
   function finish(value){if(done){value?.close();return;}done=true;root.clearTimeout(timer);resolve(value);}
   try{
    request=root.indexedDB.open(DATABASE,VERSION);
    request.onupgradeneeded=()=>{try{const db=request.result;if(!db.objectStoreNames.contains(STORE))db.createObjectStore(STORE);}catch{try{request.transaction?.abort();}catch{}}};
    request.onblocked=()=>finish(null);
    request.onerror=event=>{event.preventDefault();finish(null);};
    request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>db.close();if(!db.objectStoreNames.contains(STORE)){db.close();finish(null);}else finish(db);};
   }catch{finish(null);}
  });
 }
 async function access(mode,operation){
  const db=await open();if(!db)return{ok:false};
  return new Promise(resolve=>{
   let transaction,value,done=false;const timer=root.setTimeout(()=>{try{transaction?.abort();}catch{}finish(false);},DEADLINE);
   function finish(ok){if(done)return;done=true;root.clearTimeout(timer);db.close();resolve(ok?{ok:true,value}:{ok:false});}
   try{
    transaction=db.transaction(STORE,mode);
    transaction.oncomplete=()=>finish(true);transaction.onabort=()=>finish(false);transaction.onerror=()=>finish(false);
    const request=operation(transaction.objectStore(STORE));request.onsuccess=()=>{value=request.result;};
   }catch{try{transaction?.abort();}catch{}finish(false);}
  });
 }
 function serial(project,operation,fallback){
  const before=queues.get(project)||Promise.resolve();
  const result=before.then(operation,operation).catch(()=>fallback),tail=result.then(()=>{});
  queues.set(project,tail);void tail.then(()=>{if(queues.get(project)===tail)queues.delete(project);});
  return result;
 }
 function sameBytes(left,right){return left.byteLength===right.byteLength&&left.every((value,index)=>value===right[index]);}
 function create({project}={}){
  if(typeof project!=='string'||!/^https:\/\/[a-z0-9-]+\.supabase\.co$/u.test(project))throw Error('INVALID_AUTOFILL_PROJECT');
  const aad=()=>new root.TextEncoder().encode(JSON.stringify({version:VERSION,origin:root.location.origin,project}));
  const intentKey=project+':intent';
  const nonce=()=>Array.from(root.crypto.getRandomValues(new Uint8Array(16)),value=>value.toString(16).padStart(2,'0')).join('');
  const intent=value=>!!value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===3&&['version','project','nonce'].every(key=>own(value,key))&&value.version===VERSION&&value.project===project&&typeof value.nonce==='string'&&/^[0-9a-f]{32}$/u.test(value.nonce);
  const marker=value=>({version:VERSION,project,nonce:value});
  async function beginIntent(){const token=nonce();return(await access('readwrite',store=>store.put(marker(token),intentKey))).ok?token:null;}
  async function snapshot(){
   let capturedIntent;
   const result=await access('readonly',store=>{const request=store.get(intentKey);request.onsuccess=()=>{capturedIntent=request.result;};return store.get(project);});
   if(!result.ok||!record(result.value,project)||!intent(capturedIntent))return null;
   return{row:result.value,intent:capturedIntent.nonce};
  }
  async function decode(stored){
   if(!stored)return null;
   const row=stored.row;let clear;
   try{
    clear=new Uint8Array(await root.crypto.subtle.decrypt({name:'AES-GCM',iv:row.iv,additionalData:aad(),tagLength:128},row.key,row.cipher));
    if(clear.byteLength>MAX_BYTES)return null;
    const parsed=JSON.parse(new root.TextDecoder('utf-8',{fatal:true}).decode(clear));
    return fields(parsed)?{...stored,value:{email:parsed.email,password:parsed.password}}:null;
   }catch{return null;}finally{clear?.fill(0);}
  }
  function encode(value){
   try{
    if(!supported()||!fields(value))return null;
    const copy={email:value.email,password:value.password};if(!fields(copy))return null;
    const clear=new root.TextEncoder().encode(JSON.stringify(copy));
    if(clear.byteLength>MAX_BYTES){clear.fill(0);return null;}
    return{email:copy.email,clear};
   }catch{return null;}
  }
  async function encrypt(clear){
   const key=await root.crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);if(!secretKey(key))return null;
   const iv=root.crypto.getRandomValues(new Uint8Array(12)),cipher=new Uint8Array(await root.crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(),tagLength:128},key,clear)),row={version:VERSION,project,key,iv,cipher};
   return record(row,project)?row:null;
  }
  async function commitIntent(token,row){
   let changed=false;
   const result=await access('readwrite',store=>{
    const request=store.get(intentKey);
    request.addEventListener('success',()=>{try{if(!intent(request.result)||request.result.nonce!==token)return;store.put(row,project);changed=true;}catch{try{store.transaction.abort();}catch{}}});return request;
   });return result.ok&&changed;
  }
  async function compareAndWrite(expected,next,expectedIntent){
   let changed=false;const nextIntent=nonce();
   const result=await access('readwrite',store=>{
    const request=store.get(intentKey);
    request.addEventListener('success',()=>{
     try{
      if(!intent(request.result)||request.result.nonce!==expectedIntent)return;
      const rowRequest=store.get(project);
      rowRequest.onsuccess=()=>{try{
       const actual=rowRequest.result;
       if(!record(actual,project)||!sameBytes(actual.iv,expected.iv)||!sameBytes(actual.cipher,expected.cipher))return;
       store.put(marker(nextIntent),intentKey);if(next===null)store.delete(project);else store.put(next,project);changed=true;
      }catch{try{store.transaction.abort();}catch{}}};
     }catch{try{store.transaction.abort();}catch{}}
    });return request;
   });
   return result.ok&&changed;
  }
  // Queue only native storage steps. A slow decrypt/encrypt must not defer a
  // later tab's consent revocation or an already requested mutation's intent.
  function read(){if(!supported())return Promise.resolve(null);return serial(project,snapshot,null).then(decode).then(stored=>stored?stored.value:null).catch(()=>null);}
  function save(value){
   const input=encode(value);if(!input)return Promise.resolve(false);
   const reserved=serial(project,beginIntent,null);
   return reserved.then(async token=>{try{if(!token)return false;const row=await encrypt(input.clear);return !!row&&await serial(project,()=>commitIntent(token,row),false);}finally{input.clear.fill(0);}}).catch(()=>false);
  }
  function clear(){if(!supported())return Promise.resolve(false);return serial(project,async()=>{const token=nonce();return(await access('readwrite',store=>{store.put(marker(token),intentKey);return store.delete(project);})).ok;},false);}
  function updateMatching(value){
   const input=encode(value);if(!input)return Promise.resolve(false);
   const captured=serial(project,snapshot,null);
   return captured.then(decode).then(async stored=>{
    try{if(!stored||stored.value.email.toLowerCase()!==input.email.toLowerCase())return false;const row=await encrypt(input.clear);return !!row&&await serial(project,()=>compareAndWrite(stored.row,row,stored.intent),false);}finally{input.clear.fill(0);}
   }).catch(()=>{input.clear.fill(0);return false;});
  }
  function clearMatching(email){
   if(!supported()||typeof email!=='string'||!email||email.length>320)return Promise.resolve(false);
   return serial(project,snapshot,null).then(decode).then(stored=>!!stored&&stored.value.email.toLowerCase()===email.toLowerCase()&&serial(project,()=>compareAndWrite(stored.row,null,stored.intent),false)).catch(()=>false);
  }
  return Object.freeze({read,save,clear,updateMatching,clearMatching});
 }
 root.SnoteLoginAutofill=Object.freeze({create});
})(typeof window!=='undefined'?window:globalThis);
