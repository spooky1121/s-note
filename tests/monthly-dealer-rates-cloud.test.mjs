import test from 'node:test';
import assert from 'node:assert/strict';
import { createDealerRateStore, normalizeDealerRates, normalizeDealerRateSnapshot, MAX_DEALER_RATE } from '../assets/monthly-dealer-rates-cloud.js';

const companyId='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',userId='11111111-1111-4111-8111-111111111111',memberId='22222222-2222-4222-8222-222222222222';
const context={companyId,userId},month='2026-12';
const rates=(buyRate=10)=>({[memberId]:{buyRate,sellRate:0,yardRate:null}});
const snapshot=(version=0,rates={})=>({companyId,userId,month,version,rates});
const denied=(promise,code)=>assert.rejects(promise,error=>error.code===code);
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};

test('normalization preserves unset, zero and largest integral won without mutation',()=>{
 const input=rates(MAX_DEALER_RATE),result=normalizeDealerRates(input);assert.deepEqual(result,input);assert.notEqual(result,input);assert.notEqual(result[memberId],input[memberId]);
 assert.deepEqual(normalizeDealerRateSnapshot({...snapshot(2,input),privateName:'DROP'}, {...context,month}),snapshot(2,input));
});
test('normalization rejects malformed maps, fields, identities and amounts',()=>{
 for(const input of [null,[],new Date(),{name:rates()[memberId]},{'ABCDEFAB-0000-0000-0000-000000000000':rates()[memberId]},{[memberId]:{buyRate:1,sellRate:2}},{[memberId]:{...rates()[memberId],name:'PII'}},...[-1,0.1,MAX_DEALER_RATE+1,NaN,Infinity,'10',false,undefined,{},[]].map(value=>({[memberId]:{...rates()[memberId],buyRate:value}}))])assert.throws(()=>normalizeDealerRates(input),error=>error.code==='INVALID_DATA');
 const oversized=Object.fromEntries(Array.from({length:2001},(_,i)=>[i.toString(16).padStart(8,'0')+'-0000-0000-0000-000000000000',rates()[memberId]]));assert.throws(()=>normalizeDealerRates(oversized),error=>error.code==='INVALID_DATA');
 for(const changed of [{month:'2026-11'},{companyId:memberId},{userId:memberId}])assert.throws(()=>normalizeDealerRateSnapshot({...snapshot(),...changed},{...context,month}),error=>error.code==='CONTEXT_CHANGED');
});
test('load asks for exact company, user and month and clones the response',async()=>{
 const response=snapshot(0,{}),calls=[];const store=createDealerRateStore({rpc:async(name,args)=>{calls.push({name,args});return {data:response,error:null};}},context,()=>true);
 assert.deepEqual(await store.load(month),response);assert.deepEqual(calls,[{name:'snote_monthly_dealer_rates_load',args:{p_expected_company_id:companyId,p_expected_user_id:userId,p_month:month}}]);
 for(const bad of ['2026-00','2026-13','0000-01','26-12','2026-12-01',null])await denied(store.load(bad),'INVALID_DATA');assert.equal(calls.length,1);
});
test('save sends immutable captured input, exact month and CAS version',async()=>{
 const hold=deferred(),calls=[],input=rates();const store=createDealerRateStore({rpc:async(name,args)=>{calls.push({name,args});await hold.promise;return {data:snapshot(1,args.p_rates)};}},context,()=>true);
 const pending=store.save(month,input,0);input[memberId].buyRate=999;await Promise.resolve();hold.resolve();assert.deepEqual(await pending,snapshot(1,rates()));assert.equal(calls[0].name,'snote_monthly_dealer_rates_save');assert.equal(calls[0].args.p_expected_version,0);assert.deepEqual(calls[0].args.p_rates,rates());
});
test('context invalidation rejects pending loads and prevents queued writes from leaking to new actor',async()=>{
 let current=true;const hold=deferred(),calls=[];const store=createDealerRateStore({rpc:async(name,args)=>{calls.push(name);await hold.promise;return {data:snapshot(1,args.p_rates||{})};}},context,()=>current);
 const first=store.save(month,rates(),0),second=store.save(month,rates(20),1);await Promise.resolve();current=false;hold.resolve();await denied(first,'CONTEXT_CHANGED');await denied(second,'CONTEXT_CHANGED');assert.deepEqual(calls,['snote_monthly_dealer_rates_save']);
 const loadHold=deferred();current=true;const loading=createDealerRateStore({rpc:()=>loadHold.promise},context,()=>current).load(month);current=false;loadHold.resolve({data:snapshot()});await denied(loading,'CONTEXT_CHANGED');
});
test('captured context mutation and foreign response identity are rejected',async()=>{
 const mutable={...context};const store=createDealerRateStore({rpc:async()=>({data:snapshot()})},mutable,()=>true);mutable.companyId=memberId;await denied(store.load(month),'CONTEXT_CHANGED');
 const foreign=createDealerRateStore({rpc:async()=>({data:{...snapshot(),companyId:memberId}})},context,()=>true);await denied(foreign.load(month),'CONTEXT_CHANGED');
});
test('lost save acknowledgement recovers exact committed state without issuing another write',async()=>{
 for(const response of ['throw','malformed']){const calls=[];const store=createDealerRateStore({rpc:async(name)=>{calls.push(name);if(name.endsWith('_save')){if(response==='throw')throw new Error('lost response');return {data:{bad:true}};}return {data:snapshot(1,rates())};}},context,()=>true);assert.deepEqual(await store.save(month,rates(),0),snapshot(1,rates()));assert.deepEqual(calls,['snote_monthly_dealer_rates_save','snote_monthly_dealer_rates_load']);}
});
test('lost save response preserves NETWORK when remote baseline is unchanged',async()=>{
 const store=createDealerRateStore({rpc:async(name)=>name.endsWith('_save')?{error:{message:'timeout'}}:{data:snapshot()}},context,()=>true);await denied(store.save(month,rates(),0),'NETWORK');
});
test('CAS conflict returns the validated remote snapshot and never overwrites it',async()=>{
 const calls=[];const store=createDealerRateStore({rpc:async(name)=>{calls.push(name);return name.endsWith('_save')?{error:{code:'40001',message:'MONTHLY_RATES_CONFLICT'}}:{data:snapshot(2,rates(77))};}},context,()=>true);
 await assert.rejects(()=>store.save(month,rates(),0),error=>error.code==='CONFLICT'&&assert.deepEqual(error.snapshot,snapshot(2,rates(77)))===undefined);assert.equal(calls.length,2);
});
test('same exact request retry recognizes prior commit but refuses newer identical versions',async()=>{
 for(const version of [1,2]){const store=createDealerRateStore({rpc:async(name)=>name.endsWith('_save')?{error:{code:'40001'}}:{data:snapshot(version,rates())}},context,()=>true);if(version===1)assert.deepEqual(await store.save(month,rates(),0),snapshot(1,rates()));else await denied(store.save(month,rates(),0),'CONFLICT');}
});
test('authorization and input failures do not trigger a retry write or expose server text',async()=>{
 for(const [error,code]of [[{code:'42501',message:'secret'},'FORBIDDEN'],[{code:'42501',message:'MONTHLY_RATES_CONTEXT_CHANGED'},'CONTEXT_CHANGED']]){let calls=0;const store=createDealerRateStore({rpc:async()=>{calls++;return {error};}},context,()=>true);await assert.rejects(()=>store.save(month,rates(),0),e=>e.code===code&&!e.message.includes('secret'));assert.equal(calls,1);}
 let calls=0;const store=createDealerRateStore({rpc:async()=>{calls++;}},context,()=>true);for(const version of [-1,1.1,2147483648,null])await denied(store.save(month,rates(),version),'INVALID_DATA');await denied(store.save(month,rates('wrong'),0),'INVALID_DATA');assert.equal(calls,0);
});
test('serialized saves recover after failure and preserve distinct months',async()=>{
 const calls=[];const store=createDealerRateStore({rpc:async(name,args)=>{calls.push({name,month:args.p_month});if(args.p_month===month)return {error:{code:'42501'}};return {data:{...snapshot(1,rates()),month:args.p_month}};}},context,()=>true);
 const first=store.save(month,rates(),0),second=store.save('2027-01',rates(),0);await denied(first,'FORBIDDEN');assert.equal((await second).month,'2027-01');assert.deepEqual(calls.map(x=>x.month),[month,'2027-01']);
});
