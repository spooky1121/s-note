'use strict';
// Pure comparison of stored and printed registration values. No page, files,
// network or real vehicles.
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('./encar/node_modules/jsdom');

test('a comparison accepts same-scan fallback fields but never overrides conflicts or borrows dates',()=>{
  const api=require('../assets/registration-comparison.js');
  const item={expected:api.expected({name:'Model 3',format:'003',manufactureYearMonth:'2024-11',modelYear:'2025'})};
  const fields={model:'Model 3',registrationFormat:'003',manufactureYearMonth:'2024-11',modelYear:'2025'};
  const taxEvidence={model:null,registrationFormat:null,manufactureYearMonth:null,modelYear:null};
  const result=api.compare(item,{fields,taxEvidence});
  assert.deepEqual([3,4,8,7].map(i=>result.results[i]),['일치','일치','일치','누락']);
  const conflicted=api.compare(item,{fields,taxEvidence:{...taxEvidence,conflicts:['registrationFormat']}});
  assert.equal(conflicted.actual[4],'');
  const invalidYear=api.compare(item,{fields,taxEvidence:{...taxEvidence,conflicts:['manufactureYear']}});
  assert.equal(invalidYear.actual[8],'');
  assert.equal(api.compare(item,{fields,taxEvidence:{registrationFormat:'1003'}}).results[4],'불일치');
});

test('new purchase and vehicle detail never restore a split VIN from legacy fields',t=>{
  const {window:w}=new JSDOM('',{runScripts:'outside-only'});t.after(()=>w.close());
  w.eval(fs.readFileSync(path.join(__dirname,'../assets/registration-comparison.js'),'utf8'));
  w.zc77Sanitize=(_key,value)=>value||'';
  w.zc77Valid=(_key,value)=>!!value;
  const review=w.SnoteRegistrationComparison.reviewFields;
  const model='Mercedes-Benz GLC300 e 4MATIC';
  assert.equal(review({model}).model,model);
  for(const key of ['model','registrationFormat']){
    for(const vin of ['KNAABCD01AA123456','KNAABCD01 AA123456']){
      assert.equal(review({[key]:'Mercedes-Benz '+vin,taxEvidence:{[key]:null}})[key],'');
    }
  }
  assert.equal(review({registrationFormat:'32025',taxEvidence:{conflicts:['registrationFormat']}}).registrationFormat,undefined);
});

test('use the stored registration name and measurements without leaking identifiers or modifying evidence',()=>{
  const api=require('../assets/registration-comparison.js');
  const car={plate:'PRIVATE',vin:'PRIVATE',group:'모델 Y',make:'테슬라',registrationFormat:'003',
    registrationEvidence:{name:'Model Y Long Range',format:'3',maxPayloadKg:0,seatingCapacity:5,fuel:'전기',origin:'imported'},
    inventoryAcquisitionTax:{valuation:{identity:{maxPayloadKg:50}}}};
  const before=structuredClone(car);
  const reference=api.reference(car),values=api.expected(reference);
  assert.deepEqual([1,3,4,5,11,12].map(i=>values[i]),['외산','Model Y Long Range','003','전기','5','0']);
  assert.equal(JSON.stringify(reference).includes('PRIVATE'),false);
  assert.equal(api.expected(api.reference(null)).every(v=>!v),true);
  assert.deepEqual(car,before);
});

test('a read-only comparison uses independent 16 fields, calendar source, DB validation and no stored vehicle changes',async()=>{
  const api=require('../assets/registration-comparison.js');
  const values=require('../assets/vehicle-standard-value.js');
  const raw={vehicleType:'중형 승용',origin:'외산',manufacturer:'TESLA',model:'Model Y Long Range',
    registrationFormat:'3',fuelType:'전기',usage:'자가용',modelYear:'2025',manufactureYearMonth:'2024-12',
    firstRegistrationDate:'2025-01-02',engineType:'3D3',seatingCapacity:5,maxPayloadKg:0,displacementCc:null,
    grossWeightKg:2500,specManagementNumber:'A08-1-00115-0237-1321'};
  const item={expected:api.keys.map(k=>api.clean(raw[k])),acquiredOn:'2027-01-01',unchanged:true};
  Object.assign(item,api.compare(item,{taxEvidence:raw}));
  assert.equal(item.results.filter(r=>r==='일치').length,15);
  const match={priceWon:68000000,eco:true,sheet:'표',row:495,standards:{private:[0,0,40730000,34000000]}};
  const assess=()=>api.assess(item,{verifiedSearch:async()=>({match,total:1})},values);
  assert.match(await assess(),/제작연도 2024년.*34,000,000원/);
  item.actual[8]='';
  match.standards.private[2]=values.calculate({acquiredOn:item.acquiredOn,modelYear:'2025',category:'passenger',origin:'imported',use:'private',history:'unchanged',priceWon:match.priceWon}).standardWon;
  assert.match(await assess(),/모델연도 2025년.*경과 2년/);
  item.acquiredOn='2026-01-01';
  assert.match(await assess(),/적용 보류/);
});
