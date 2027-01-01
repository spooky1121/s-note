'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {begin,plan,outcome}=require('../assets/registration-region-learning.js');
const row=(retry,missing,corrected=0,direct=0)=>({direct,retry,missing,corrected});
const stats={modern:{seats:row(1,5),spec:row(5,1)}};
const both={seatingCapacity:true,specManagementNumber:true};
const expected={specFirst:true,samples:6};
const before={vin:'VIN',modelYear:'2025',specManagementNumber:'QA'};
const read={...before,seatingCapacity:5};
const e={...read,reviewed:true,specManagementNumber:'QZ'};
const car={id:'sample-car-id',registrationEvidence:e,vin:'VIN',year:2025};
const sample=new Blob(['synthetic bytes']);
function fake(){
 const actor={key:'session',company_id:'A',user_id:'member',canWrite:true};
 const calls=[];
 const bridge={context:()=>({...actor}),regionStats:async()=>stats,
   observeRegions:async(ctx,args)=>{calls.push(args);return {recorded:true};}};
 return {actor,bridge,calls};
}
test('normal order for unknown layouts, populated cells, sparse, malformed and ambiguous stats',()=>{
 assert.deepEqual(plan('modern',stats,both),expected);
 for(const layout of ['legacy','unknown','__proto__','modern '])
   assert.deepEqual(plan(layout,stats,both),{});
 for(const value of [false,null,1,'true',undefined]){
   assert.deepEqual(plan('modern',stats,{...both,seatingCapacity:value}),{});
   assert.deepEqual(plan('modern',stats,{...both,specManagementNumber:value}),{});
 }
 for(const spec of [undefined,row(4,0),row(1,7),row(5,1,30),row(-1,6),row('8',0),row(9.2,2),row(1e9,0)]){
   assert.deepEqual(plan('modern',{modern:{...stats.modern,spec}},both),{});
 }
});
test('only direct reads and verified local retries are successful, not blanks, corrections or assistance',()=>{
 const direct=outcome(before,read,e);
 assert.deepEqual(direct,{vin:'direct',year:'direct',spec:'corrected',seats:'retry'});
 assert.deepEqual(outcome({}, {}, e),{vin:'missing',year:'missing',spec:'missing',seats:'missing'});
 assert.equal(outcome(before,read,{...e,modelYear:'2024'}).year,'corrected');
 assert.equal(outcome(before,read,{...e,seatingCapacity:null}).seats,'corrected');
 assert.ok(Object.values(outcome(before,read,e,true)).every(v=>v==='assisted'));
});
test('deferred, idempotent write only after explicit review, with no raw data in the outcomes',async()=>{
 const {calls,bridge}=fake(),view=begin('modern',bridge);
 assert.deepEqual(view.order(both),{});
 await Promise.resolve();
 assert.deepEqual(view.order(both),expected);
 assert.equal(view.prepare(sample,car,before,read,false),undefined);
 assert.equal(view.prepare(sample,{...car,registrationEvidence:{...e,reviewed:false}},before,read,true),undefined);
 const ack=view.prepare(sample,car,before,read,true);
 assert.equal(calls.length,0);
 assert.deepEqual(await Promise.all([ack(),ack()]),[true,true]);
 assert.equal(calls.length,1);
 const [payload]=calls;
 assert.deepEqual(Object.keys(payload).sort(),['p_car_id','p_document_key','p_layout','p_regions']);
 assert.match(payload.p_document_key,/^[a-f0-9]{64}$/);
 assert.deepEqual(payload.p_regions,{vin:'direct',year:'direct',seats:'retry',spec:'corrected'});
 assert.doesNotMatch(JSON.stringify(payload),/VIN|synthetic|QZ|QA/);
 for(const flag of ['restoredVin','assisted','recheckSeat','conflicts']){
   const row={...car,registrationEvidence:{...e,[flag]:flag==='conflicts'?['vin']:true}};
   await view.prepare(sample,row,before,read,true)();
   assert.ok(Object.values(calls.at(-1).p_regions).every(v=>v==='assisted'));
 }
});
test('company, actor, epoch, write permission and offline guards also apply during digest',async()=>{
 const keys=new Set();
 for(const field of ['company_id','user_id','key','canWrite']){
   const {calls,bridge,actor}=fake(),session=begin('modern',bridge);
   const send=session.prepare(sample,car,before,read,true);
   const pending=send();
   actor[field]=field==='canWrite'?false:'new';
   assert.equal(await pending,false);
   assert.equal(calls.length,0);
   assert.deepEqual(session.order(both),{});
   if(!actor.canWrite){assert.equal(begin('modern',bridge),null);continue;}
   await begin('modern',bridge).prepare(sample,car,before,read,true)();
   keys.add(calls[0].p_document_key);
 }
 assert.equal(keys.size,3);
 const {bridge}=fake();
 bridge.regionStats=async()=>{throw Error('offline');};
 bridge.observeRegions=bridge.regionStats;
 const offline=begin('modern',bridge);
 await Promise.resolve();
 assert.deepEqual(offline.order(both),{});
 assert.equal(await offline.prepare(sample,car,before,read,true)(),false);
});
test('two or more frequent corrections trigger at most one local comparison without displacing missing cells',()=>{
 const filled={seatingCapacity:false,specManagementNumber:false};
 const run=(seats,spec,flags={})=>plan('legacy',{legacy:{seats,spec}},{...filled,...flags});
 assert.deepEqual(run(row(1,1,3),row(1,2,2)),{verifyField:'seatingCapacity',samples:5});
 assert.deepEqual(run(row(1,2,2),row(1,0,4)),{verifyField:'specManagementNumber',samples:5});
 assert.deepEqual(run(row(1,1,2),row(4,2,1)),{});
 assert.deepEqual(run(row(7,2,2),row(7,4,2)),{});
 for (const flags of [{reviewSeat:7},{seatingCapacity:true},{specManagementNumber:true}])
   assert.deepEqual(run(row(2,0,4),row(2,0,5),flags),{});
});
