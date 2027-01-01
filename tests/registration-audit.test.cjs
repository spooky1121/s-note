'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('./encar/node_modules/jsdom');
const script = fs.readFileSync(path.join(__dirname,'../assets/registration-audit.js'),'utf8');

// In-memory UI fixture, no file input, OCR, network, storage or real users.
function fixture(t, role = 'admin') {
  const {window:w} = new JSDOM('<div id="zc-auto-reg-overlay"><div id="zc-auto-reg-drop"></div></div>',{runScripts:'outside-only'});
  const doc = w.document;
  w.HTMLDialogElement.prototype.showModal = function() { this.open = true; };
  w.HTMLDialogElement.prototype.close = function() { this.open = false; };
  const original = new w.Blob(['synthetic-original']), crop = new w.Blob(['synthetic-crop']);
  const calls = [], released = [], confirmed = [], signals = [];
  let serial = 0;
  w.URL.createObjectURL = blob => { assert.equal(blob,crop); return 'blob:synthetic-' + ++serial; };
  w.URL.revokeObjectURL = url => released.push(url);
  w.currentUser = {role,company:'테스트 상사'};
  w.SnoteRegistrationCrop = {
    propose:async blob => {assert.equal(blob,original); return crop;},
    confirmPreview:blob => {assert.equal(blob,crop); confirmed.push(blob); return true;}
  };
  w.SnoteRegistrationAuditBridge = {
    valid:() => true,
    list:async () => {
      calls.push('list');
      return [0,1].map(index => ({index,make:'TEST',name:'Sample',format:'O0-I1'}));
    },
    image:async (index,options) => {assert.equal(options?.consent,true); calls.push(index); return original;},
    recognize:async (blob,signal) => {
      assert.equal(blob,crop);
      assert.equal(confirmed.length,signals.length + 1);
      assert.equal(signal.aborted,false);
      signals.push(signal);
      calls.push('read');
      return {fields:{model:'Sample',registrationFormat:'O0-I1'},taxEvidence:{
        vehicleType:'승용', origin:'외산', manufacturer:calls.length === 3 ? 'WRONG' : 'TEST', fuelType:null
      }};
    }
  };
  w.eval(fs.readFileSync(path.join(__dirname,'../assets/registration-comparison.js'),'utf8'));
  w.eval(script);
  t.after(() => { w.SnoteRegistrationAudit.reset(); w.close(); });
  const dialog = doc.querySelector('dialog'), open = doc.querySelector('#snote-registration-audit-open');
  const button = key => dialog.querySelector('[data-action="' + key + '"]');
  const consent = key => dialog.querySelector('[data-consent="' + key + '"]');
  const preview = dialog.querySelector('img');
  preview.decode = async () => {};
  Object.defineProperties(preview,{
    complete:{value:true,configurable:true},naturalWidth:{value:1200,configurable:true},naturalHeight:{value:500}
  });
  async function load() {
    assert.equal(consent('read').checked,false);
    assert.equal(button('crop').disabled,true);
    consent('read').click();
    await button('crop').onclick();
  }
  async function review() {
    await load();
    assert.equal(preview.hidden,false);
    assert.equal(consent('privacy').checked,false);
    assert.equal(button('run').disabled,true);
    consent('privacy').click();
    assert.equal(button('run').disabled,false);
  }
  const inputs = () => [...dialog.querySelectorAll('tbody input')];
  const status = () => dialog.querySelector('strong').textContent;
  return {w, dialog, open, button, consent, preview, load, review, inputs, status, calls, released, original, confirmed};
}

test('only admins can open, and list loading waits for the user', async t => {
  const {open,calls,w} = fixture(t,'dealer');
  assert.equal(open.hidden,true);
  await open.onclick();
  assert.deepEqual(calls,[]);
  w.currentUser.role = 'admin';
  w.SnoteRegistrationAuditBridge.valid = () => false;
  w.SnoteRegistrationAudit.refresh();
  assert.equal(open.hidden,true);
  await open.onclick();
  assert.deepEqual(calls,[]);
});

test('each file and retry needs fresh consent and only mismatches can change on a retry', async t => {
  const {open,button,review,inputs,status,calls,released,dialog,consent,confirmed} = fixture(t);
  assert.equal(open.hidden,false);
  await open.onclick();
  assert.deepEqual(calls,['list']);
  assert.match(status(),/테스트 상사 · 등록증 2건 · 목록 1번/);
  for (const term of ['Supabase','이 기기','원본은 업로드하지','S-NOTE','Google Vision','소유자','주민등록번호','주소','차대번호','차량번호'])
    assert.ok(dialog.textContent.includes(term),term);
  assert.deepEqual(inputs().map(input=>input.value),['','','TEST','Sample','O0-I1','',...Array(10).fill('')]);
  for (const index of [0,1]) {
    assert.equal(button('run').hidden,true);
    await button('run').onclick();
    await button('crop').onclick();
    assert.equal(calls.length,1+2*index);
    await review();
    assert.match(dialog.querySelector('.audit-message').textContent,/의심/);
    assert.equal(calls.at(-1),index);
    assert.equal(confirmed.length,index);
    inputs()[0].value = '승용';
    inputs()[1].value = '외산';
    await Promise.all([button('run').onclick(),button('run').onclick()]);
    assert.equal(confirmed.length,index+1);
    assert.equal(consent('privacy').checked,false);
    assert.ok(inputs().every(input=>input.disabled));
    if (!index) {
      assert.match(status(),/일치 4 · 불일치 1 · 누락 11/);
      button('next').click();
    }
  }
  assert.match(status(),/완료 2\/2 · 일치 9 · 불일치 1 · 누락 22/);
  assert.equal(button('retry').hidden,false);
  button('retry').click();
  assert.ok(inputs().every(input=>input.disabled));
  await review();
  await button('run').onclick();
  assert.match(status(),/완료 2\/2 · 일치 10 · 불일치 0 · 누락 22/);
  assert.equal(button('retry').hidden,true);
  assert.deepEqual(calls,['list',0,'read',1,'read',0,'read']);
  assert.equal(released.length,3);
  button('close').click();
  assert.equal(dialog.open,false);
  assert.equal(inputs().length,0);
  assert.equal(status(),'');
});

test('cancelled, original or empty proposals fail closed and account changes abort late reads', async t => {
  const {w,open,button,original,dialog,inputs,calls,load,review,consent,confirmed} = fixture(t);
  await open.onclick();
  const propose = w.SnoteRegistrationCrop.propose;
  for (const blob of [null, original, new w.Blob()]) {
    w.SnoteRegistrationCrop.propose = async () => blob;
    await load();
    assert.equal(consent('privacy').disabled,true);
    await button('run').onclick();
    assert.equal(calls.includes('read'),false);
  }
  assert.equal(confirmed.length,0);
  w.SnoteRegistrationCrop.propose = propose;
  await review();
  const task = Promise.withResolvers();
  let pendingSignal;
  w.SnoteRegistrationAuditBridge.recognize = (_,signal) => {pendingSignal=signal;return task.promise;};
  const pending = button('run').onclick();
  w.currentUser = {role:'admin',company:'테스트 상사'};
  w.SnoteRegistrationAudit.refresh();
  assert.equal(pendingSignal.aborted,true);
  task.resolve({fields:{model:'LATE'}});
  await pending;
  assert.equal(dialog.open,false);
  assert.equal(inputs().length,0);
  assert.equal(dialog.textContent.includes('LATE'),false);
});

test('confirmation waits for the exact preview and a fresh affirmative decision', async t => {
  const {w,open,button,consent,load,review,preview,calls,released,confirmed} = fixture(t);
  await open.onclick();
  const task=Promise.withResolvers(), started=Promise.withResolvers();
  preview.decode=()=>{started.resolve();return task.promise;};
  const pending=load();
  await started.promise;
  assert.equal(preview.hidden,true);
  assert.equal(consent('privacy').disabled,true);
  consent('privacy').click();
  await button('run').onclick();
  assert.deepEqual(calls,['list',0]);
  task.resolve();
  await pending;
  assert.equal(preview.hidden,false);
  assert.equal(consent('privacy').checked,false);
  await button('run').onclick();
  consent('privacy').click();
  consent('privacy').click();
  await button('run').onclick();
  assert.equal(confirmed.length,0);
  consent('privacy').click();
  consent('price').click();
  button('discard').click();
  assert.equal(preview.hasAttribute('src'),false);
  assert.equal(consent('price').checked,false);
  await button('crop').onclick();
  assert.deepEqual(calls,['list',0]);
  await review();
  preview.src='blob:other';
  await button('run').onclick();
  assert.equal(confirmed.length,0);
  assert.deepEqual(released,['blob:synthetic-1','blob:synthetic-2']);
  await review();
  w.SnoteRegistrationCrop.confirmPreview=()=>false;
  await button('run').onclick();
  assert.deepEqual(calls,['list',0,0,0]);
  assert.equal(consent('privacy').checked,false);
  assert.equal(button('crop').disabled,true);
});

test('failed or zero-size previews cannot enable confirmation',async t=>{
  const {open,button,consent,load,preview,released,calls}=fixture(t);
  await open.onclick();
  preview.decode=async()=>{throw Error();};
  await load();
  assert.equal(consent('privacy').disabled,true);
  preview.decode=async()=>{};
  Object.defineProperty(preview,'naturalWidth',{value:0});
  await load();
  assert.equal(consent('privacy').disabled,true);
  assert.equal(preview.hasAttribute('src'),false);
  await button('run').onclick();
  assert.deepEqual(calls,['list',0,0]);
  assert.equal(released.length,2);
});

test('skip, close and auth reset clear approvals, release resources and ignore late previews',async t=>{
  const {w,open,button,consent,load,review,dialog,preview,released,calls}=fixture(t);
  let releases=0;
  w.SnoteRegistrationAuditBridge.release=()=>releases++;
  await open.onclick();
  await review();
  button('skip').click();
  assert.equal(consent('privacy').checked,false);
  assert.equal(button('crop').disabled,true);
  const task=Promise.withResolvers(), started=Promise.withResolvers();
  preview.decode=()=>{started.resolve();return task.promise;};
  const pending=load();
  await started.promise;
  button('close').click();
  assert.equal(releases,1);
  assert.equal(released.length,2);
  await open.onclick();
  task.resolve();
  await pending;
  assert.equal(preview.hidden,true);
  assert.equal(consent('privacy').disabled,true);
  await review();
  w.dispatchEvent(new w.Event('snote:auth-reset'));
  assert.equal(releases,2);
  assert.equal(released.length,3);
  assert.equal(consent('privacy').checked,false);
  assert.equal(dialog.open,false);
  assert.deepEqual(calls,['list',0,1,'list',0]);
});

test('a changed company or expired scope invalidates the current file even for the same admin',async t=>{
  const {w,open,button,consent,review,dialog,confirmed,calls}=fixture(t);
  await open.onclick();
  consent('read').click();
  w.currentUser.company='다른 상사';
  await button('crop').onclick();
  assert.equal(dialog.open,false);
  assert.equal(consent('read').checked,false);
  assert.deepEqual(calls,['list']);
  await open.onclick();
  await review();
  w.SnoteRegistrationAuditBridge.current=()=>false;
  await button('run').onclick();
  assert.equal(dialog.open,false);
  assert.equal(consent('privacy').checked,false);
  assert.equal(confirmed.length,0);
  assert.deepEqual(calls,['list','list',0]);
});

test('failure consumes consent and closing a subsequent recognition aborts its signal',async t=>{
  const {w,open,button,consent,review,dialog,calls}=fixture(t);
  await open.onclick();
  w.SnoteRegistrationAuditBridge.recognize=async()=>{throw Error();};
  await review();
  await button('run').onclick();
  assert.equal(consent('privacy').checked,false);
  await button('crop').onclick();
  assert.deepEqual(calls,['list',0]);
  await review();
  const task=Promise.withResolvers();
  let signal;
  w.SnoteRegistrationAuditBridge.recognize=(_,active)=>{signal=active;return task.promise;};
  const pending=button('run').onclick();
  button('close').click();
  assert.equal(signal.aborted,true);
  task.resolve({fields:{model:'LATE'}});
  await pending;
  assert.equal(dialog.open,false);
  assert.equal(dialog.textContent.includes('LATE'),false);
});

test('Supabase price lookup is optional, including during catalog enrichment',async t=>{
  const {w,open,button,consent,review}=fixture(t);
  await open.onclick();
  let lookups=0;
  w.SnoteRegistrationAuditBridge.recognize=async()=>({taxEvidence:{
    vehicleType:'승용',origin:'외산',manufacturer:'TEST',model:'Sample',registrationFormat:'O0-I1'
  }});
  w.SnoteRegistrationCatalog={enrich:async(data,options)=>{
    if(options?.search)await options.search({});
    else lookups++;
    return {data};
  }};
  w.SnoteVehiclePriceLookup={verifiedSearch:async()=>{lookups++;return {total:0};}};
  w.SnoteVehicleStandardValue={rules:{}};
  await review();
  assert.equal(consent('price').checked,false);
  await button('run').onclick();
  assert.equal(lookups,0);
  await button('price').onclick();
  assert.equal(lookups,1);
  button('next').click();
  await review();
  consent('price').click();
  await button('run').onclick();
  assert.equal(lookups,3);
  assert.equal(consent('price').checked,false);
});

test('read-only audit handles missing files and never treats missing values as verified zeros', async t=>{
  const {w,open,button,inputs,status,review}=fixture(t);
  await open.onclick();
  button('skip').click();
  assert.match(status(),/건너뜀 1/);
  assert.equal(inputs().length,16);
  inputs()[12].value='0';
  w.SnoteRegistrationAuditBridge.recognize=async()=>({taxEvidence:{maxPayloadKg:0}});
  await review();
  await button('run').onclick();
  assert.match(status(),/일치 1 · 불일치 0 · 누락 15/);
  assert.equal(button('retry').hidden,false);
});

test('the audit accepts same-scan fallback fields but never overrides conflicts or borrows dates',()=>{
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
  const {w}=fixture(t);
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

test('read-only audit uses independent 16 fields, calendar source, DB validation and no stored vehicle changes',async()=>{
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
