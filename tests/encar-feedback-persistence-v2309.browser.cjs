'use strict';
// Actual cloud bridge and owner-dataset CAS, synthetic Auth/data only.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {chromium}=require('./encar/node_modules/playwright');
const {fixture,setBrowser,finish}=require('./encar/browser-smoke.cjs');
const OUT=process.env.ENCAR_FEEDBACK_CAS_DIR||'/workspace/work/encar-feedback-v2309/persistence';
const ACTOR='11111111-1111-4111-8111-111111111111',ALIAS='cld_'+ACTOR.replaceAll('-','').slice(0,18),CAR='encar-car-1',OTHER='encar-car-2',PLATE='12가3456';
const ID='43123456',SECOND='43999999',THIRD='43888888',results=[];
const CASE=process.env.ENCAR_FEEDBACK_CAS_SCENARIO||'all';
fs.mkdirSync(OUT,{recursive:true});
const clone=value=>JSON.parse(JSON.stringify(value));
const hash=()=>crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname,'../snote-app-cloud.js'))).digest('hex');
async function setup(width=1440,rows=null){
 const f=await fixture(width,rows,{lookupUnavailable:true}),p=f.page;
 await p.waitForFunction(()=>typeof window.snoteEncarIdBridge?.rejectLink==='function'&&typeof window.snoteEncarIdBridge?.rejectedIds==='function');
 await p.evaluate(existing=>{const S=__encarFixtureState;if(existing)__encarFixtureRevision=1;S.revisions.set('cars:'+S.user.id,__encarFixtureRevision);S.queue.clear();},!!rows);
 return f;
}
async function state(p){return p.evaluate(()=>{const c=snoteEncarIdBridge.context('encar-car-1','detail');return{wire:structuredClone(__encarFixtureCars),runtime:structuredClone(cars),writes:structuredClone(__encarFixtureWrites),revision:__encarFixtureRevision,excluded:c?snoteEncarIdBridge.rejectedIds(c):null,saved:c?snoteEncarIdBridge.saved(c):null,canWrite:c?snoteEncarIdBridge.canWriteFeedback(c):false,pending:__encarFixtureState.queue.size};});}
async function call(p,method,value){return p.evaluate(async({method,value})=>{try{const context=snoteEncarIdBridge.context('encar-car-1','detail');return{value:await snoteEncarIdBridge[method](context,...(value===undefined?[]:[value]))};}catch(error){return{error:error.code||error.message};}},{method,value});}
const reject=(p,id=ID)=>call(p,'rejectLink',{id,plate:PLATE});
const accept=(p,id=ID)=>call(p,'saveLink',{id,plate:PLATE,provider:'overseas',confirmed:true});
async function release(p){await p.evaluate(()=>{__encarFixtureWriteMode='ok';__encarFixtureReleaseWrite();});}
function pass(name,extra={}){results.push({name,passed:true,...extra});console.log('PASS '+name);}
async function basic(width){
 const f=await setup(width),p=f.page;
 try{
  const original=await state(p);assert(original.canWrite);assert.deepEqual(original.excluded,[]);
  const answer=await reject(p);assert.deepEqual(Object.keys(answer.value).sort(),['excludedIds','saved']);assert.equal(answer.value?.saved,true);assert.deepEqual(answer.value.excludedIds,[ID]);
  let now=await state(p);assert.deepEqual(now.excluded,[ID]);assert.deepEqual(now.wire[1],original.wire[1]);assert.equal(now.wire[0].buy,original.wire[0].buy);assert.equal(now.wire[0].sell,original.wire[0].sell);assert.equal(now.writes.length,1);assert.equal(now.writes[0].p_owner,ACTOR);assert.equal(now.wire[0].encarLookupFeedback.plate,PLATE);
  assert.equal((await reject(p)).value?.saved,true);assert.equal((await state(p)).writes.length,1,'A repeated rejection is a canonical no-op');
  assert.equal((await reject(p,SECOND)).value?.saved,true);assert.deepEqual((await state(p)).excluded,[ID,SECOND]);
  assert.equal((await accept(p,ID)).value?.saved,true);now=await state(p);assert.equal(now.saved.id,ID);assert.deepEqual(now.excluded,[SECOND]);assert.equal(now.wire[0].encarLinks.id,ID);
  assert.equal((await reject(p,THIRD)).value?.saved,true);now=await state(p);assert.equal(now.saved.id,ID,'Rejecting another result keeps the selected link');assert.deepEqual(now.excluded,[SECOND,THIRD]);
  const price=await call(p,'savePrice',{id:ID,plate:PLATE,priceWon:12000000,checkedAt:new Date().toISOString(),source:'encar'});assert.equal(price.value?.saved,true);assert.deepEqual((await state(p)).excluded,[SECOND,THIRD]);
  assert.equal((await reject(p,ID)).value?.saved,true);now=await state(p);assert.equal(now.saved,null,'Rejecting the selected advertisement clears only that link');assert.deepEqual(now.excluded,[SECOND,THIRD,ID]);assert.equal(now.wire[0].buy,original.wire[0].buy);assert.equal(now.wire[0].sell,original.wire[0].sell);assert.deepEqual(now.wire[1],original.wire[1]);
  const savedRows=clone(now.wire);await finish(f);
  const fresh=await setup(width,savedRows);try{const restored=await state(fresh.page);assert.deepEqual(restored.excluded,[SECOND,THIRD,ID]);assert.equal(restored.saved,null);assert.equal(restored.writes.length,0);assert.equal((await accept(fresh.page,THIRD)).value?.saved,true);const chosen=await state(fresh.page);assert.equal(chosen.saved.id,THIRD);assert.deepEqual(chosen.excluded,[SECOND,ID]);await finish(fresh);}catch(error){await fresh.context.close().catch(()=>{});throw error;}
  pass('persistent selection/rejection, price preservation and fresh-context restore '+width);
 }catch(error){await p.screenshot({path:path.join(OUT,'failure-basic-'+width+'.png')}).catch(()=>{});await f.context.close().catch(()=>{});throw error;}
}
async function acknowledgements(){
 const f=await setup(),p=f.page;
 try{
  await p.evaluate(()=>__encarFixtureWriteMode='hold');const held=reject(p);await p.waitForFunction(()=>__encarFixtureWriteWaiting);
  let s=await state(p);assert.deepEqual(s.excluded,[],'Optimistic local metadata cannot become confirmed exclusions');assert.equal(s.wire[0].encarLookupFeedback,undefined);await release(p);assert.equal((await held).value?.saved,true);assert.deepEqual((await state(p)).excluded,[ID]);
  await p.evaluate(()=>__encarFixtureWriteMode='fail');const failed=await reject(p,SECOND);assert(failed.error);s=await state(p);assert.deepEqual(s.excluded,[ID]);assert.deepEqual(s.wire[0].encarLookupFeedback.excludedIds,[ID]);
  await p.evaluate(()=>__encarFixtureWriteMode='ok');assert.equal((await reject(p,SECOND)).value?.saved,true);s=await state(p);assert.deepEqual(s.excluded,[ID,SECOND]);assert.equal(s.writes.length,2);
  await p.evaluate(()=>__encarFixtureWriteMode='lost-response');const lost=await reject(p,THIRD);assert(lost.error);s=await state(p);assert.deepEqual(s.excluded,[ID,SECOND]);assert.deepEqual(s.wire[0].encarLookupFeedback.excludedIds,[ID,SECOND,THIRD]);
  await p.evaluate(()=>__encarFixtureWriteMode='ok');assert.equal((await reject(p,THIRD)).value?.saved,true);s=await state(p);assert.deepEqual(s.excluded,[ID,SECOND,THIRD]);assert.equal(s.writes.length,3,'Lost-ACK retry acknowledges exactly the previous committed mutation');
  await finish(f);pass('held ACK, failed write retry and lost-ACK readback');
 }catch(error){await f.context.close().catch(()=>{});throw error;}
}
async function invalidAndScope(){
 const f=await setup(),p=f.page;
 try{
  for(const value of [null,{}, {id:12345678,plate:PLATE},{id:'12345',plate:PLATE},{id:'43123456 ',plate:PLATE},{id:ID,plate:'34나5678'},{id:ID,plate:PLATE,unknown:true}])assert((await call(p,'rejectLink',value)).error);
  assert.equal((await state(p)).writes.length,0);
  await p.evaluate(()=>{currentUser.role='accountant';__encarFixtureState.members[0].role='accountant';});
  const readonly=await state(p);assert.equal(readonly.canWrite,false);assert((await reject(p)).error);assert.equal((await state(p)).writes.length,0);
  await p.evaluate(()=>{currentUser.role='dealer';__encarFixtureState.members[0].role='dealer';});assert((await state(p)).canWrite);
  await p.evaluate(()=>{__encarFixtureState.members[0].active=false;});assert((await reject(p)).error);assert.equal((await state(p)).writes.length,0);
  await p.evaluate(()=>__encarFixtureState.members[0].active=true);await finish(f);pass('invalid inputs and accountant/inactive write fences');
 }catch(error){await f.context.close().catch(()=>{});throw error;}
}
async function staleView(){
 const f=await setup(),p=f.page;
 try{
  const original=await state(p);await p.evaluate(()=>__encarFixtureWriteMode='hold');const pending=reject(p).catch(error=>({transportError:error.message}));await p.waitForFunction(()=>__encarFixtureWriteWaiting);
  await p.evaluate(()=>openVehicle('encar-car-2'));await release(p);assert((await pending).error,'Old-view ACK cannot report success in the next vehicle');
  const s=await state(p);assert.deepEqual(s.wire[1],original.wire[1]);assert.equal(await p.evaluate(()=>activeCarId),OTHER);assert.equal(await p.evaluate(()=>{const context=snoteEncarIdBridge.context('encar-car-2','detail');return snoteEncarIdBridge.rejectedIds(context).length;}),0);
  await finish(f);pass('late ACK leaves the newly opened vehicle isolated');
 }catch(error){await f.context.close().catch(()=>{});throw error;}
}
async function limitAndPlate(){
 const f=await setup(),p=f.page;let wire;
 try{wire=(await state(p)).wire;await finish(f);}catch(error){await f.context.close().catch(()=>{});throw error;}
 wire[0].encarLookupFeedback={version:1,plate:PLATE,excludedIds:Array.from({length:100},(_,i)=>String(43123000+i))};
 const full=await setup(1440,wire);try{assert.equal((await state(full.page)).excluded.length,100);const blocked=await reject(full.page,SECOND);assert(blocked.error);assert.equal((await state(full.page)).writes.length,0);const chosen=wire[0].encarLookupFeedback.excludedIds[0];assert.equal((await accept(full.page,chosen)).value?.saved,true);assert.equal((await state(full.page)).excluded.length,99);await finish(full);}catch(error){await full.context.close().catch(()=>{});throw error;}
 wire[0].plate='56다7890';const changed=await setup(1440,wire);try{assert.deepEqual((await state(changed.page)).excluded,[],'A different full plate does not inherit old rejected IDs');assert.equal((await state(changed.page)).writes.length,0);await finish(changed);}catch(error){await changed.context.close().catch(()=>{});throw error;}
 pass('bounded exclusions and plate-bound feedback');
}
async function lateScopes(){
 for(const mutation of ['client','user','company','actor','role','logout','owner']){
  const f=await setup(),p=f.page;console.log('CHECK late scope '+mutation);
  try{
   await p.evaluate(()=>{window.__feedbackOldBase=snoteEncarIdBridge.context('encar-car-1','detail');__encarFixtureWriteMode='hold';});
   const pending=reject(p).catch(error=>({transportError:error.message}));await p.waitForFunction(()=>__encarFixtureWriteWaiting);
   await p.evaluate(kind=>{const S=__encarFixtureState;if(kind==='client')S.client={...S.client};if(kind==='user')S.user={...S.user};if(kind==='company')S.company={...S.company};if(kind==='actor')currentUser={...currentUser};if(kind==='role'){currentUser.role='admin';S.members[0].role='admin';}if(kind==='logout'){S.ready=false;S.user=null;}if(kind==='owner')cars.find(row=>row.id==='encar-car-1').ownerId='former-owner';},mutation);
   await release(p);assert((await pending).error,mutation+' changed while ACK was pending');
   const oldRead=await p.evaluate(()=>({current:snoteEncarIdBridge.current(__feedbackOldBase),excluded:snoteEncarIdBridge.rejectedIds(__feedbackOldBase),saved:snoteEncarIdBridge.saved(__feedbackOldBase),canWrite:snoteEncarIdBridge.canWriteFeedback(__feedbackOldBase)}));
   assert.equal(oldRead.current,false,mutation);assert.deepEqual(oldRead.excluded,[],mutation);assert.equal(oldRead.saved,null,mutation);assert.equal(oldRead.canWrite,false,mutation);
   await finish(f);
  }catch(error){await f.context.close().catch(()=>{});throw error;}
 }
 pass('late client/user/company/actor/in-place role/logout/former-owner ACK isolation');
}
async function inconsistentSaved(){
 const seed=await setup();let rows;
 try{assert.equal((await accept(seed.page,ID)).value?.saved,true);rows=(await state(seed.page)).wire;await finish(seed);}catch(error){await seed.context.close().catch(()=>{});throw error;}
 rows[0].encarLookupFeedback={version:1,plate:PLATE,excludedIds:[ID,SECOND]};
 const f=await setup(1440,rows),p=f.page;
 try{
  assert.equal((await state(p)).saved,null,'A persisted rejected ID cannot be reopened as the saved link');assert.deepEqual((await state(p)).excluded,[ID,SECOND]);
  await p.evaluate(()=>__encarFixtureWriteMode='hold');const pending=accept(p,ID).catch(error=>({transportError:error.message}));await p.waitForFunction(()=>__encarFixtureWriteWaiting);
  let now=await state(p);assert.equal(now.saved,null,'Manual confirmation remains hidden until the exact server ACK');assert.deepEqual(now.excluded,[ID,SECOND]);
  await release(p);assert.equal((await pending).value?.saved,true);now=await state(p);assert.equal(now.saved.id,ID);assert.deepEqual(now.excluded,[SECOND]);await finish(f);pass('inconsistent saved/rejected link stays hidden until explicit confirmation ACK');
 }catch(error){await f.context.close().catch(()=>{});throw error;}
}
async function mutableCaller(){
 const f=await setup(),p=f.page;
 try{
  const answer=await p.evaluate(async()=>{const base=snoteEncarIdBridge.context('encar-car-1','detail'),value={id:'43123456',plate:'12가3456'},pending=snoteEncarIdBridge.rejectLink(base,value);value.id='43999999';return pending;});assert.deepEqual(answer.excludedIds,[ID]);assert.deepEqual((await state(p)).excluded,[ID]);
  const chosen=await p.evaluate(async()=>{const base=snoteEncarIdBridge.context('encar-car-1','detail'),value={id:'43123456',plate:'12가3456',provider:'overseas',confirmed:true},pending=snoteEncarIdBridge.saveLink(base,value);value.id='43999999';value.confirmed=false;return pending;});assert.equal(chosen.saved,true);const now=await state(p);assert.equal(now.saved.id,ID);assert.deepEqual(now.excluded,[]);await finish(f);pass('queued feedback actions capture validated caller ID and confirmation');
 }catch(error){await f.context.close().catch(()=>{});throw error;}
}
async function pendingPlateChange(){
 const f=await setup(),p=f.page;
 try{
  assert.equal((await accept(p,ID)).value?.saved,true);assert.equal((await reject(p,SECOND)).value?.saved,true);
  await p.evaluate(()=>{window.__feedbackOldBase=snoteEncarIdBridge.context('encar-car-1','detail');const S=__encarFixtureState,original=S.client.rpc;let hold=true;S.client.rpc=async(name,args)=>{if(name==='zc_write_dataset'&&hold){hold=false;__encarFixtureWriteWaiting=true;await new Promise(resolve=>__encarFixtureReleaseWrite=resolve);__encarFixtureWriteWaiting=false;}return original(name,args);};});const pending=reject(p,ID).catch(error=>({transportError:error.message}));await p.waitForFunction(()=>__encarFixtureWriteWaiting);
  await p.evaluate(()=>{const S=__encarFixtureState,newPlate='56다7890';cars.find(row=>row.id==='encar-car-1').plate=newPlate;__encarFixtureCars[0].plate=newPlate;__encarFixtureRevision++;S.loading=true;try{localStorage.setItem(carsStoreKey(currentUser.username),JSON.stringify(__encarFixtureCars));}finally{S.loading=false;}S.revisions.set('cars:'+S.user.id,__encarFixtureRevision);});
  const next=await p.evaluate(()=>{const base=snoteEncarIdBridge.context('encar-car-1','detail');return{plate:base.plate,excluded:snoteEncarIdBridge.rejectedIds(base),saved:snoteEncarIdBridge.saved(base)};});assert.equal(next.plate,'56다7890');assert.deepEqual(next.excluded,[]);assert.equal(next.saved,null,'An old pending previous link cannot leak into a new full plate');
  f.answerAlert(/^다른 기기에서 먼저 변경한 장부가 있습니다\./);await release(p);assert((await pending).error);assert.equal((await state(p)).wire[0].plate,'56다7890','A stale CAS attempt cannot overwrite the later authoritative plate');await finish(f);pass('pending rejection does not expose previous link/exclusions after authoritative plate change');
 }catch(error){await f.context.close().catch(()=>{});throw error;}
}
(async()=>{const before=hash(),browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});setBrowser(browser);try{if(['all','basic'].includes(CASE))for(const width of [1440,390])await basic(width);if(['all','ack'].includes(CASE))await acknowledgements();if(['all','scope'].includes(CASE)){await invalidAndScope();await staleView();await lateScopes();await pendingPlateChange();}if(['all','limit'].includes(CASE))await limitAndPlate();if(['all','inconsistent'].includes(CASE))await inconsistentSaved();if(['all','mutable'].includes(CASE))await mutableCaller();assert.equal(hash(),before,'Runtime changed during test; rerun against frozen source');fs.writeFileSync(path.join(OUT,CASE==='all'?'results.json':'results-'+CASE+'.json'),JSON.stringify({passed:true,syntheticOnly:true,productionWrites:0,cloudSha256:before,results},null,2)+'\n');}finally{await browser.close();}})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
