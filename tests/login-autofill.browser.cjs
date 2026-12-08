'use strict';
// Actual Chromium IndexedDB/CryptoKey storage. Every credential is synthetic;
// no Auth/provider/service request or production account is used.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const{chromium}=require('./encar/node_modules/playwright');
const ROOT=path.join(__dirname,'..'),SOURCE=fs.readFileSync(path.join(ROOT,'assets/login-autofill.js'),'utf8');
const ORIGIN='https://autofill-vault.example',PROJECT='https://vault-fixture.supabase.co',OTHER='https://other-vault-fixture.supabase.co';
const OUT=process.env.SNOTE_LOGIN_AUTOFILL_ARTIFACTS||'/workspace/work/login-autofill-v2312/vault';
fs.mkdirSync(OUT,{recursive:true});
const results=[],errors=[],outbound=[];
const helper=async page=>page.evaluate(()=>{
 window.__vaultTestStore=(project,transform)=>new Promise((resolve,reject)=>{
  const request=indexedDB.open('snote-login-autofill',1);request.onerror=()=>reject(Error('Test DB open failed'));
  request.onsuccess=()=>{const db=request.result,tx=db.transaction('credentials',transform?'readwrite':'readonly'),store=tx.objectStore('credentials');let value;
   const get=store.get(project);get.onsuccess=()=>{value=get.result;if(transform)transform(store,value);};
   tx.oncomplete=()=>{db.close();resolve(value);};tx.onabort=()=>{db.close();reject(Error('Test DB transaction failed'));};
  };
 });
});
async function pageFor(context){const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));await page.goto(ORIGIN,{waitUntil:'domcontentloaded'});await helper(page);return page;}
async function run(name,fn){await fn();results.push({name,passed:true});console.log('PASS',name);}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'}),context=await browser.newContext();
 await context.route('**/*',route=>{if(route.request().url()===ORIGIN+'/')return route.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><meta charset="utf-8"><title>Synthetic local vault</title><script>'+SOURCE+'</script>'});outbound.push(route.request().url());return route.abort();});
 const page=await pageFor(context),second=await pageFor(context);
 try{
  await run('native encrypted row survives page reload without an application expiry or plaintext credentials',async()=>{
   assert.equal(await page.evaluate(async({project})=>{
    const value={email:'Remembered@example.invalid',password:'Synthetic!Password가123'},vault=SnoteLoginAutofill.create({project});
    if(await vault.read()!==null||!await vault.save(value))return false;
    const row=await __vaultTestStore(project),serialized=JSON.stringify(row),allStorage=JSON.stringify([Object.entries(localStorage),Object.entries(sessionStorage)]);
    if(Object.keys(row).sort().join(',')!=='cipher,iv,key,project,version'||!(row.key instanceof CryptoKey)||row.key.extractable||row.key.algorithm.name!=='AES-GCM'||row.key.algorithm.length!==256)return false;
    try{await crypto.subtle.exportKey('raw',row.key);return false;}catch{}
    if(row.iv.byteLength!==12||serialized.includes(value.email)||serialized.includes(value.password)||allStorage.includes(value.email)||allStorage.includes(value.password))return false;
    if(new TextDecoder().decode(row.cipher).includes(value.password)||Object.hasOwn(row,'expiresAt'))return false;
    const wrongAad=new TextEncoder().encode(JSON.stringify({version:1,origin:'https://other-origin.invalid',project}));
    try{await crypto.subtle.decrypt({name:'AES-GCM',iv:row.iv,additionalData:wrongAad,tagLength:128},row.key,row.cipher);return false;}catch{}
    return JSON.stringify(await vault.read())===JSON.stringify(value);
   },{project:PROJECT}),true);
   await page.reload({waitUntil:'domcontentloaded'});await helper(page);
   assert.equal(await page.evaluate(async project=>{const original=Date.now;Date.now=()=>original()+100*365*86400000;try{const value=await SnoteLoginAutofill.create({project}).read();return value?.email==='Remembered@example.invalid'&&value?.password==='Synthetic!Password가123';}finally{Date.now=original;}},PROJECT),true);
  });
  await run('independent projects, nonce replacement, captured input, and FIFO save/clear cannot leak or revive stale credentials',async()=>{
   assert.equal(await page.evaluate(async({project,other})=>{
    const a=SnoteLoginAutofill.create({project}),b=SnoteLoginAutofill.create({project:other});if(await b.read()!==null)return false;
    const before=await __vaultTestStore(project);if(!await a.save({email:'new@example.invalid',password:'NextSynthetic!123'}))return false;const after=await __vaultTestStore(project);
    if(before.iv.every((byte,index)=>byte===after.iv[index]))return false;
    const input={email:'captured@example.invalid',password:'CaptureSynthetic!123'},pending=a.save(input);input.email='mutated@example.invalid';input.password='MutatedSynthetic!123';if(!await pending||(await a.read()).email!=='captured@example.invalid')return false;
    if(!await b.save({email:'separate@example.invalid',password:'SeparateSynthetic!123'}))return false;
    const sibling=SnoteLoginAutofill.create({project}),first=a.save({email:'first@example.invalid',password:'FirstSynthetic!123'}),clear=sibling.clear(),last=a.save({email:'last@example.invalid',password:'LastSynthetic!123'});
    const ordered=await Promise.all([first,clear,last]);if(ordered[1]!==true||ordered[2]!==true||(await sibling.read()).email!=='last@example.invalid')return false;
    const clearing=sibling.clear(),read=a.read();if(!await clearing||await read!==null||await __vaultTestStore(project)!==undefined)return false;
    return(await b.read()).email==='separate@example.invalid';
   },{project:PROJECT,other:OTHER}),true);
  });
  await run('strict schema, malformed ciphertext and mismatched project/AAD fail closed while clear removes the whole row',async()=>{
   assert.equal(await page.evaluate(async({project,other})=>{
    const vault=SnoteLoginAutofill.create({project});
    for(const invalid of [null,{},[],{email:'x@example.invalid',password:''},{email:'x@example.invalid',password:'a'.repeat(4097)},{email:'x'.repeat(321),password:'BoundedSynthetic!123'},{email:' leading@example.invalid',password:'BoundedSynthetic!123'},{email:'x@example.invalid',password:'BoundedSynthetic!123',extra:true}])if(await vault.save(invalid)!==false)return false;
    for(const projectValue of ['http://fixture.supabase.co','https://fixture.supabase.co/path','https://fixture.supabase.co.evil.invalid',null]){try{SnoteLoginAutofill.create({project:projectValue});return false;}catch{}}
    for(const mutate of ['version','foreign','cipher','iv','extractable','usages','extra']){
     if(!await vault.save({email:'valid@example.invalid',password:'ValidSynthetic!123'}))return false;
     const replacement=mutate==='extractable'?await crypto.subtle.generateKey({name:'AES-GCM',length:256},true,['encrypt','decrypt']):mutate==='usages'?await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt']):null;
     await __vaultTestStore(project,(store,row)=>{if(mutate==='version')row.version=2;if(mutate==='foreign')row.project=other;if(mutate==='cipher')row.cipher[0]^=1;if(mutate==='iv')row.iv=new Uint8Array(13);if(replacement)row.key=replacement;if(mutate==='extra')row.password='Never accepted';store.put(row,project);});
     if(await vault.read()!==null)return false;
    }
    if(!await vault.clear()||await __vaultTestStore(project)!==undefined)return false;
    if(await vault.updateMatching({email:'missing@example.invalid',password:'NoResurrection!123'})!==false||await vault.clearMatching('missing@example.invalid')!==false)return false;
    return await vault.read()===null;
   },{project:PROJECT,other:OTHER}),true);
  });
  await run('conditional password update and deletion are account matched and cannot overwrite a newer cross-tab save or opt-out',async()=>{
   assert.equal(await page.evaluate(async project=>{
    const vault=SnoteLoginAutofill.create({project});if(!await vault.save({email:'Owner@example.invalid',password:'OwnerSynthetic!123'}))return false;
    if(await vault.updateMatching({email:'other@example.invalid',password:'OtherSynthetic!123'})!==false||await vault.clearMatching('other@example.invalid')!==false)return false;
    if(!await vault.updateMatching({email:'owner@example.invalid',password:'ChangedSynthetic!123'}))return false;
    return(await vault.read()).password==='ChangedSynthetic!123';
   },PROJECT),true);
   for(const race of ['clear','replace','delete-cas']){
    await page.evaluate(async({project,race})=>{
     const vault=SnoteLoginAutofill.create({project});await vault.save({email:'owner@example.invalid',password:'BeforeRaceSynthetic!123'});
     const name=race==='delete-cas'?'decrypt':'encrypt',original=crypto.subtle[name].bind(crypto.subtle);window.__vaultRelease=null;window.__vaultHeld=false;
     crypto.subtle[name]=async(...args)=>{window.__vaultHeld=true;await new Promise(resolve=>window.__vaultRelease=resolve);return original(...args);};
     window.__vaultOriginal={name,original};window.__vaultPending=race==='delete-cas'?vault.clearMatching('owner@example.invalid'):vault.updateMatching({email:'owner@example.invalid',password:'LateRaceSynthetic!123'});
    },{project:PROJECT,race});
    await page.waitForFunction(()=>__vaultHeld===true);
    assert.equal(await second.evaluate(async({project,race})=>{const vault=SnoteLoginAutofill.create({project});return race==='clear'?vault.clear():vault.save({email:'newer@example.invalid',password:'NewerSynthetic!123'});},{project:PROJECT,race}),true);
    assert.equal(await page.evaluate(async()=>{const{name,original}=__vaultOriginal;crypto.subtle[name]=original;__vaultRelease();return await __vaultPending;}),false);
    assert.equal(await second.evaluate(async({project,race})=>{const value=await SnoteLoginAutofill.create({project}).read();return race==='clear'?value===null:value?.email==='newer@example.invalid'&&value?.password==='NewerSynthetic!123';},{project:PROJECT,race}),true);
   }
   assert.equal(await page.evaluate(async project=>{const vault=SnoteLoginAutofill.create({project});return await vault.clearMatching('NEWER@example.invalid')&&await vault.read()===null;},PROJECT),true);
  });
  await run('persistent nonsecret intent prevents an older ordinary save from reviving an opt-out or replacing a newer tab account',async()=>{
   for(const race of ['absent-clear','existing-clear','replace']){
    await page.evaluate(async({project,race})=>{
     const vault=SnoteLoginAutofill.create({project});await vault.clear();if(race==='existing-clear')await vault.save({email:'earlier@example.invalid',password:'EarlierSynthetic!123'});
     const original=crypto.subtle.encrypt.bind(crypto.subtle);window.__vaultHeld=false;window.__vaultRelease=null;
     crypto.subtle.encrypt=async(...args)=>{window.__vaultHeld=true;await new Promise(resolve=>window.__vaultRelease=resolve);return original(...args);};window.__vaultOriginal={name:'encrypt',original};
     window.__vaultPending=vault.save({email:'older-save@example.invalid',password:'OlderSaveSynthetic!123'});
    },{project:PROJECT,race});
    await page.waitForFunction(()=>__vaultHeld===true);
    assert.equal(await second.evaluate(async({project,race})=>{const vault=SnoteLoginAutofill.create({project});return race==='replace'?vault.save({email:'newer-tab@example.invalid',password:'NewerTabSynthetic!123'}):vault.clear();},{project:PROJECT,race}),true);
    assert.equal(await page.evaluate(async()=>{crypto.subtle.encrypt=__vaultOriginal.original;__vaultRelease();return await __vaultPending;}),false);
    assert.equal(await second.evaluate(async({project,race})=>{const vault=SnoteLoginAutofill.create({project}),value=await vault.read();if(race==='replace')return value?.email==='newer-tab@example.invalid';const row=await __vaultTestStore(project),marker=await __vaultTestStore(project+':intent');return value===null&&row===undefined&&Object.keys(marker).sort().join(',')==='nonce,project,version';},{project:PROJECT,race}),true);
   }
  });
  await run('a slow earlier read cannot postpone an already called save until after another tab opts out',async()=>{
   await page.evaluate(async project=>{
    const vault=SnoteLoginAutofill.create({project});await vault.save({email:'before-queue@example.invalid',password:'BeforeQueueSynthetic!123'});
    const original=crypto.subtle.decrypt.bind(crypto.subtle);window.__vaultHeld=false;window.__vaultRelease=null;crypto.subtle.decrypt=async(...args)=>{window.__vaultHeld=true;await new Promise(resolve=>window.__vaultRelease=resolve);return original(...args);};window.__vaultOriginal={name:'decrypt',original};window.__vaultRead=vault.read();
   },PROJECT);
   await page.waitForFunction(()=>__vaultHeld===true);
   await page.evaluate(project=>{window.__queuedSave=SnoteLoginAutofill.create({project}).save({email:'queued@example.invalid',password:'QueuedSynthetic!123'});},PROJECT);
   // The later clear is acknowledged while the old decrypt remains held.
   // A save that already committed may report true, but it cannot run anew
   // after the held read is released and recreate the cleared credential.
   assert.equal(await second.evaluate(async project=>SnoteLoginAutofill.create({project}).clear(),PROJECT),true);
   assert.equal(typeof await page.evaluate(async()=>{crypto.subtle.decrypt=__vaultOriginal.original;__vaultRelease();await __vaultRead;return await __queuedSave;}),'boolean');
   assert.equal(await second.evaluate(async project=>await SnoteLoginAutofill.create({project}).read()===null&&await __vaultTestStore(project)===undefined,PROJECT),true);
  });
  await run('unavailable and blocked IndexedDB fail within a bounded operation without writing plaintext fallbacks',async()=>{
   const isolated=await browser.newContext();await isolated.route('**/*',route=>route.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><script>'+SOURCE+'</script>'}));const denied=await pageFor(isolated);
   try{
    assert.equal(await denied.evaluate(async project=>{Object.defineProperty(window,'indexedDB',{configurable:true,value:{open(){throw Error('Synthetic storage denied');}}});const vault=SnoteLoginAutofill.create({project});return await vault.read()===null&&await vault.save({email:'denied@example.invalid',password:'DeniedSynthetic!123'})===false&&await vault.clear()===false&&localStorage.length===0&&sessionStorage.length===0;},PROJECT),true);
    await denied.reload({waitUntil:'domcontentloaded'});await denied.clock.install();
    await denied.evaluate(project=>{window.__blockedOpens=0;Object.defineProperty(window,'indexedDB',{configurable:true,value:{open(){__blockedOpens++;return{};}}});window.__blockedRead=SnoteLoginAutofill.create({project}).read();},PROJECT);
    await denied.waitForFunction(()=>__blockedOpens===1);await denied.clock.fastForward(2001);assert.equal(await denied.evaluate(()=>__blockedRead),null);
   }finally{await isolated.close();}
  });
  assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);
  fs.writeFileSync(path.join(OUT,'results.json'),JSON.stringify({passed:true,syntheticOnly:true,productionReads:0,productionWrites:0,sourceSha256:createHash('sha256').update(SOURCE).digest('hex'),results},null,2)+'\n');
 }finally{await context.close();await browser.close();}
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
