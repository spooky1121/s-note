'use strict';
const assert=require('node:assert/strict'),M=require('../assets/home-priorities.js');
let passed=0;const test=(name,fn)=>{fn();passed++;console.log('PASS '+name);};
const car=(patch={})=>({id:'car-1',ownerId:'dealer-1',model:'가상 차량',plate:'123가4567',status:'판매중',purchaseAt:'2026-08-31',...patch});
const ready=rows=>({state:'ready',rows});
const workflow=(patch={})=>({role:'dealer',asOf:'2026-11-29',vehicles:ready([car()]),customerInput:{state:'unavailable'},...patch});
const kind=(w,k,options)=>M.project(w,options).find(row=>row.kind===k);
test('unknown intake and accounting sources never fabricate a zero or expose stale source rows',()=>{
 const dealer=M.project(workflow({customerInput:{state:'loading',rows:[{carId:'stale',ownerId:'other',status:'pending'}]}}));
 assert.equal(dealer[0].count,null);assert.equal(dealer[0].state,'loading');assert.deepEqual(dealer[0].items,[]);
 const accountant=M.project(workflow({role:'accountant',documents:{state:'unavailable',rows:[car({missingGroups:['registration']})]}}));
 assert(accountant.every(task=>task.count===null));assert(accountant.every(task=>task.items.length===0));
});
test('verified empty sources produce exact zeros while no completion status is invented for transfer registration',()=>{
 const tasks=M.project(workflow({role:'accountant',documents:ready([]),settlement:ready([]),transferRegistration:{state:'ready',rows:[]}}));
 assert.equal(tasks[0].count,null);assert.equal(tasks[0].label,'이전등록 확인');assert.equal(tasks[1].count,0);assert.equal(tasks[2].count,0);
});
test('dealer priorities use contract status without claiming a contract form is complete or incomplete',()=>{
 const result=kind(workflow({vehicles:ready([car({status:'계약중'}),car({id:'sold',status:'판매완료'}),car({id:'stock'})])}),'contract-progress');
 assert.equal(result.label,'계약 진행');assert.equal(result.count,1);assert.deepEqual(result.items.map(row=>row.id),['car-1']);
 assert(!JSON.stringify(result).includes('contractData'));
});
test('90-day boundary is exact with valid purchase dates and sold future or invalid dates are excluded',()=>{
 const rows=[car(),car({id:'89',purchaseAt:'2026-09-01'}),car({id:'old',purchaseAt:'2026/07/01'}),car({id:'future',purchaseAt:'2026-12-01'}),car({id:'invalid',purchaseAt:'2026-02-30'}),car({id:'sold',status:'판매완료',purchaseAt:'2025-01-01'})];
 const result=kind(workflow({vehicles:ready(rows)}),'long-inventory');assert.equal(result.count,2);assert.deepEqual(result.items.map(row=>[row.id,row.days]),[['old',151],['car-1',90]]);
 assert.equal(kind(workflow({asOf:'invalid'}),'long-inventory').count,null);
});
test('leap dates and dotted date formats use real calendar validation',()=>{
 assert.notEqual(M.date('2024.2.29'),null);assert.equal(M.date('2025.2.29'),null);assert.equal(M.date('0000-01-01'),null);
 const result=kind(workflow({asOf:'2024-05-29',vehicles:ready([car({purchaseAt:'2024-02-29'})])}),'long-inventory');assert.equal(result.count,1);assert.equal(result.items[0].days,90);
});
test('confirmed intake counts active pending vehicles once and excludes expired revoked submitted sold or unmatched requests',()=>{
 const input=(carId,patch={})=>({carId,ownerId:'dealer-1',status:'pending',expiresAt:'2026-12-01T00:00:00Z',...patch});
 const rows=[car(),car({id:'submitted'}),car({id:'expired'}),car({id:'revoked'}),car({id:'sold',status:'판매완료'})];
 const requests=[input('car-1'),input('car-1'),input('submitted',{status:'submitted',submittedAt:'2026-11-28T00:00:00Z'}),input('expired',{expiresAt:'2026-11-28T00:00:00Z'}),input('revoked',{revokedAt:'2026-11-28T00:00:00Z'}),input('sold'),input('foreign',{ownerId:'foreign-owner'})];
 const result=kind(workflow({vehicles:ready(rows),customerInput:ready(requests)}),'customer-input',{now:Date.parse('2026-11-29T00:00:00Z')});assert.equal(result.count,1);assert.deepEqual(result.items,[{id:'car-1',ownerId:'dealer-1',model:'가상 차량',plate:'123가4567'}]);
});
test('intake requests cannot be counted without a verified current vehicle projection',()=>{
 const result=kind(workflow({vehicles:{state:'loading'},customerInput:ready([{carId:'car-1',ownerId:'dealer-1',status:'pending'}])}),'customer-input');assert.equal(result.count,null);assert.deepEqual(result.items,[]);
});
test('accountant documents count vehicles with missing canonical groups rather than document files or unverified rows',()=>{
 const w=workflow({role:'accountant',documents:ready([car({missingGroups:['registration','inspection1']}),car({id:'complete',missingGroups:[]}),car({id:'one',missingGroups:['inspection2']})]),settlement:ready([])});
 const result=kind(w,'missing-documents');assert.equal(result.count,2);assert.deepEqual(result.items.map(row=>row.missingGroups),[['registration','inspection1'],['inspection2']]);
 assert.equal(kind({...w,documents:ready([car({missingGroups:['invented']})])},'missing-documents').count,null);
});
test('settlement priority means saved form review only and never claims money paid or tax reported',()=>{
 const result=kind(workflow({role:'accountant',settlement:ready([car({needsReview:true,paid:false,reported:false}),car({id:'saved',needsReview:false})])}),'settlement-review');assert.equal(result.count,1);assert.equal(result.label,'정산서 미작성·확인');assert(!JSON.stringify(result).includes('paid'));assert(!JSON.stringify(result).includes('reported'));
});
test('duplicate composite identities make authoritative sources unavailable while different dealer identities stay separate',()=>{
 assert.equal(kind(workflow({vehicles:ready([car(),car()])}),'contract-progress').count,null);
 const result=kind(workflow({vehicles:ready([car({status:'계약중'}),car({ownerId:'dealer-2',status:'계약중'})])}),'contract-progress');assert.equal(result.count,2);assert.deepEqual(result.items.map(row=>row.ownerId),['dealer-1','dealer-2']);
});
test('role change drops dealer-only tasks and all projections retain only minimal action identities and safe display fields',()=>{
 const w=workflow({vehicles:ready([car({status:'계약중',customerPhone:'private',customerName:'private',secret:'private'})])});
 assert.deepEqual(M.project(w).map(row=>row.kind),['customer-input','contract-progress','long-inventory']);assert.deepEqual(M.project({...w,role:'accountant'}).map(row=>row.kind),['transfer-registration','missing-documents','settlement-review']);assert(!JSON.stringify(M.project(w)).includes('private'));
 assert.throws(()=>M.project({...w,role:'operator'}),/INVALID_DASHBOARD_ROLE/);
});
test('projection is immutable and does not mutate authorized source objects',()=>{
 const w=workflow(),before=JSON.stringify(w),result=M.project(w);assert.equal(JSON.stringify(w),before);assert(Object.isFrozen(result));assert(Object.isFrozen(result[2]));assert(Object.isFrozen(result[2].items));assert.throws(()=>{result[2].items[0].days=1;},TypeError);
});
console.log(JSON.stringify({passed,syntheticOnly:true,externalRequests:0,dbWrites:0}));
