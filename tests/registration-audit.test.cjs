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
  const calls = [], released = [];
  w.URL.createObjectURL = blob => { assert.equal(blob,crop); return 'blob:synthetic'; };
  w.URL.revokeObjectURL = url => released.push(url);
  w.currentUser = {role};
  w.SnoteRegistrationCrop = {choose:async blob => {assert.equal(blob,original); return crop;}};
  w.SnoteRegistrationAuditBridge = {
    valid:() => true,
    list:async () => {
      calls.push('list');
      return [0,1].map(index => ({index,make:'TEST',name:'Sample',format:'O0-I1'}));
    },
    image:async index => {calls.push(index); return original;},
    recognize:async blob => {
      assert.equal(blob,crop);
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
  const inputs = () => [...dialog.querySelectorAll('tbody input')];
  const status = () => dialog.querySelector('strong').textContent;
  return {w, dialog, open, button, inputs, status, calls, released, original};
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

test('manual selection precedes each one-shot read and only mismatches can change on a retry', async t => {
  const {open,button,inputs,status,calls,released,dialog} = fixture(t);
  assert.equal(open.hidden,false);
  await open.onclick();
  assert.deepEqual(calls,['list']);
  assert.deepEqual(inputs().map(input=>input.value),['','','TEST','Sample','O0-I1','',...Array(10).fill('')]);
  for (const index of [0,1]) {
    assert.equal(button('run').hidden,true);
    await button('run').onclick();
    await button('crop').onclick();
    assert.equal(calls.at(-1),index);
    inputs()[0].value = '승용';
    inputs()[1].value = '외산';
    await Promise.all([button('run').onclick(),button('run').onclick()]);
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
  await button('crop').onclick();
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

test('cancelled, original or empty blobs cannot be submitted and account changes discard late reads', async t => {
  const {w,open,button,original,dialog,inputs,calls} = fixture(t);
  await open.onclick();
  const choose = w.SnoteRegistrationCrop.choose;
  for (const blob of [null, original, new w.Blob()]) {
    w.SnoteRegistrationCrop.choose = async () => blob;
    await button('crop').onclick();
    await button('run').onclick();
    assert.equal(calls.includes('read'),false);
  }
  w.SnoteRegistrationCrop.choose = choose;
  await button('crop').onclick();
  const task = Promise.withResolvers();
  w.SnoteRegistrationAuditBridge.recognize = () => task.promise;
  const pending = button('run').onclick();
  w.currentUser = {role:'admin'};
  task.resolve({fields:{model:'LATE'}});
  await pending;
  assert.equal(dialog.open,false);
  assert.equal(inputs().length,0);
  assert.equal(dialog.textContent.includes('LATE'),false);
});

test('read-only audit handles missing files and never treats missing values as verified zeros', async t=>{
  const {w,open,button,inputs,status}=fixture(t);
  await open.onclick();
  button('skip').click();
  assert.match(status(),/건너뜀 1/);
  assert.equal(inputs().length,16);
  inputs()[12].value='0';
  w.SnoteRegistrationAuditBridge.recognize=async()=>({taxEvidence:{maxPayloadKg:0}});
  await button('crop').onclick();
  await button('run').onclick();
  assert.match(status(),/일치 1 · 불일치 0 · 누락 15/);
  assert.equal(button('retry').hidden,false);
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
