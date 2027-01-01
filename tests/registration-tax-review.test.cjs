'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('./encar/node_modules/jsdom');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const html = read('index.html');
const dialog = html.slice(html.indexOf('<div id="zc-auto-reg-overlay"'), html.indexOf('<div id="snote201-image-zoom"'));
const script = read('assets/registration-tax-review.js');

// Existing dialog markup only. No uploads, calls, storage or embedded scripts.
function fixture(t, url) {
  const {window} = new JSDOM(dialog, {url, runScripts:'outside-only'});
  t.after(() => window.close());
  window.eval(script);
  const field = key => window.document.getElementById('zc-auto-reg-' + key);
  const type = (key, value) => {
    field(key).value = value;
    field(key).dispatchEvent(new window.Event('input', {bubbles:true}));
  };
  return {window, api:window.SnoteRegistrationTaxReview, field, type};
}

test('the original controls provide current model and format, and no extra copies are added', t => {
  const {api, type, window} = fixture(t);
  window.eval(script);
  assert.equal(window.document.querySelectorAll('#zc-auto-reg-tax-review').length, 1);
  assert.equal(window.document.querySelectorAll('[data-zc-ocr-field]').length, 6);
  api.populate({vehicleType:'중형 승용', origin:'외산', manufacturer:'TESLA', model:'RWD', registrationFormat:'03',
    modelYear:'2025', manufactureYear:'2024', firstRegistrationDate:'2026-01-03', fuelType:'전기',
    usage:'자가용', engineType:'3D3', seatingCapacity:5, maxPayloadKg:0, unrelated:'excluded'});
  type('model','Model Y Long Range');
  type('registrationFormat','3');
  assert.deepEqual({...api.read()}, {
    name:'Model Y Long Range', format:'3', category:'passenger', origin:'imported', make:'TESLA',
    fuel:'전기', manufactureYear:'2024', modelYear:'2025', firstRegistrationDate:'2026-01-03',
    use:'private', engineType:'3D3', seatingCapacity:5, maxPayloadKg:0,
    manufactureYearMonth:'', displacementCc:null, grossWeightKg:null, specManagementNumber:''
  });
});

test('late OCR cannot overwrite manual edits, and resetting removes only review data', t => {
  const {api, type, field} = fixture(t);
  type('tax-make', '검증차량');
  type('registrationFormat', 'O0-I1+2');
  type('manufactureYearMonth', '2023-10');
  api.populate({manufacturer:'OTHER', manufactureYear:'2024', origin:'국산', vehicleType:'경형 화물', usage:'영업용', maxPayloadKg:250});
  assert.equal(api.read().make, '검증차량');
  assert.equal(api.read().manufactureYear, '2023');
  assert.equal(api.read().category, 'lightTruck');
  assert.equal(api.read().origin, 'domestic');
  assert.equal(api.read().use, 'business');
  type('tax-manufactureYear', '2022');
  assert.match(field('tax-note').textContent, /다릅니다/);
  api.reset();
  assert.equal(api.read().format, 'O0-I1+2');
  assert.equal(api.read().make, '');
  assert.equal(api.read().manufactureYear, '');
  assert.equal(api.read().maxPayloadKg, null);
});

test('unknown classification, use, origin and missing production year remain blank', t => {
  const {api, field} = fixture(t);
  api.populate({vehicleType:'승용 또는 승합', usage:'관용', origin:'USA', manufacturer:'TESLA',
    modelYear:'2026', firstRegistrationDate:'2025-12-11', fuelType:'<img onerror="alert(1)">'});
  for (const key of ['category','use','origin','manufactureYear']) assert.equal(api.read()[key], '');
  assert.equal(field('tax-review').querySelector('img'), null);
  assert.match(field('tax-review').textContent, /수동 확인 필요/);
});

test('all 16 vehicle facts are editable and count once, independently of legacy dates, VIN and plate', t => {
  const {api, type, field} = fixture(t);
  type('year', '2019');
  type('vin', 'ABC12345678901234');
  type('plate', '123가4567');
  type('model', '테스트');
  type('registrationFormat', '003');
  type('manufactureYearMonth', '2024-02');
  const facts = {
    vehicleType:'승용', origin:'국산', manufacturer:'테스트차량', fuelType:'휘발유', usage:'자가용',
    modelYear:'2025', firstRegistrationDate:'2024-02-29', engineType:'G4AB', seatingCapacity:5,
    maxPayloadKg:0, displacementCc:1998, grossWeightKg:1830, specManagementNumber:'A03-1-01234-1234-0001'
  };
  api.populate(facts);
  assert.match(field('tax-count').textContent,/16\/16개 입력/);
  assert.deepEqual({...api.read()}, {
    name:'테스트', format:'003', category:'passenger', origin:'domestic', make:'테스트차량',
    fuel:'휘발유', use:'private', manufactureYear:'2024', manufactureYearMonth:'2024-02', modelYear:'2025',
    firstRegistrationDate:'2024-02-29', engineType:'G4AB', seatingCapacity:5, maxPayloadKg:0,
    displacementCc:1998, grossWeightKg:1830, specManagementNumber:'A03-1-01234-1234-0001'
  });
  type('tax-modelYear', '');
  type('tax-firstRegistrationDate', '2024-03-01');
  type('tax-engineType', 'G4CD');
  type('tax-seatingCapacity', '7');
  type('tax-maxPayloadKg', '110');
  type('tax-displacementCc', '2199');
  type('tax-grossWeightKg', '2030');
  type('tax-specManagementNumber', '010-1-00001-0001-0002');
  const manual = {...api.read()};
  api.populate(facts);
  assert.deepEqual({...api.read()}, manual);
  assert.equal(manual.modelYear, '');
  assert.equal(manual.displacementCc, 2199);
  assert.equal(manual.specManagementNumber, '010-1-00001-0001-0002');
  assert.match(field('tax-count').textContent,/15\/16개 입력/);
  api.reset();
  for (const key of ['firstRegistrationDate','specManagementNumber','engineType','modelYear']) assert.equal(api.read()[key], '');
  for (const key of ['maxPayloadKg','seatingCapacity','displacementCc','grossWeightKg']) assert.equal(api.read()[key], null);
});

test('implausible OCR values, invalid dates, exponent notation and missing capacity never become valid evidence', t => {
  const {api, type, field} = fixture(t);
  api.populate({
    firstRegistrationDate:'2025-02-29', engineType:'1234567890', maxPayloadKg:-1, seatingCapacity:61,
    displacementCc:0, grossWeightKg:60100, specManagementNumber:'invalid', modelYear:'1850'
  });
  assert.match(field('tax-count').textContent,/ 0\/16개 입력/);
  type('tax-maxPayloadKg', '0');
  assert.equal(api.read().maxPayloadKg,0);
  type('tax-displacementCc', '1e3');
  assert.equal(api.read().displacementCc,null);
  assert.equal(field('tax-displacementCc').getAttribute('aria-invalid'), 'true');
  assert.match(field('tax-note').textContent,/형식이나 범위/);
  type('tax-displacementCc', '1598');
  assert.equal(field('tax-displacementCc').getAttribute('aria-invalid'), 'false');
  assert.equal(api.read().displacementCc,1598);
  assert.match(field('tax-count').textContent,/ 2\/16개 입력/);
});

test('preserves printed single-character and dual axle motor codes', t => {
  const {api} = fixture(t);
  for (const engineType of ['7','N','256 820','7M2(전축) 7M5(후축)']) {
    api.populate({engineType});
    assert.equal(api.read().engineType, engineType);
  }
  for (const engineType of ['3456789','7M2(전축) AB(후축)','123(전축) 7M5(후축)']) {
    api.populate({engineType});
    assert.equal(api.read().engineType, '');
  }
});

test('a third-position importer letter survives review without converting similar glyphs', t => {
  const {api,type,field} = fixture(t);
  const imported = '07Z-2-00001-0002-1219';
  api.populate({specManagementNumber:imported});
  assert.equal(api.read().specManagementNumber,imported);
  for (const value of ['07I','07O','07Q','17Z','0Z7']) {
    type('tax-specManagementNumber',value+imported.slice(3));
    assert.equal(api.read().specManagementNumber,'');
    assert.equal(field('tax-specManagementNumber').getAttribute('aria-invalid'),'true');
  }
});

test('wizard assistance survives photo removal without making the empty inline review tax evidence', t => {
  const {window} = fixture(t, 'https://s-note.kr');
  const panel = window.document.createElement('div');
  panel.id = 'overlay';
  panel.className = 'open';
  panel.innerHTML = '<div class="purchase-registration-vehicle-grid"></div>' +
    ['year','plate','vin','registration-format','manufacture-year-month'].map(id => '<input id="new-'+id+'">').join('');
  window.document.body.append(panel);
  Object.assign(window, {
    currentUser:{role:'dealer'}, snote220RegistrationSession:1, zcAutoRegPendingFile:null,
    SnotePurchaseRegistration:{mode:()=>'purchase', isPending:()=>false, isSaving:()=>false},
    snote98Choice:()=>'', updateAddSummary(){},
    SnotePurchaseTax:{prefill(){assert.fail('an empty inline review must preserve wizard valuation');}}
  });
  window.eval(read('assets/purchase-document.js'));
  const doc = window.SnotePurchaseDocument;
  doc.start(panel,true);
  doc.offer({size:1},true);
  const format = panel.querySelector('#new-registration-format');
  format.value = 'TEST';
  for (const remove of [false,true]) {
    if (remove) panel.querySelector('[data-doc="remove"]').click();
    assert.equal(format.value,'TEST');
    assert.equal(doc.validate(),undefined);
    assert.equal(doc.facts(),null);
    assert.deepEqual({...doc.facts({forSave:true})},{assisted:true});
    assert.equal(doc.independent({}),false);
  }
  const fuel = panel.querySelector('#purchase-doc-tax-fuel');
  fuel.value = '전기';
  fuel.dispatchEvent(new window.Event('input',{bubbles:true}));
  assert.equal(doc.facts({forSave:true}).assisted,true);
  assert.equal(doc.facts({forSave:true}).fuel,'전기');
  doc.start(panel,true);
  doc.offer({size:1},false);
  assert.equal(doc.facts({forSave:true}),null);
  assert.equal(doc.independent({}),true);
});

test('printed trailer zero is a review-only mark, never passenger evidence', t => {
  const {api, type, field}=fixture(t);
  const seat=field('tax-seatingCapacity');
  const form={vehicleType:'소형 특수',specManagementNumber:'1R2-2-12345-0000-4123',seatingCapacity:0};
  type('model','테스트 캠핑 트레일러');
  api.populate(form);
  assert.equal(seat.value,'');
  api.populate(form,false,{trailerZero:true});
  assert.equal(seat.value,'0');
  assert.equal(seat.getAttribute('aria-invalid'),'false');
  assert.equal(api.read().seatingCapacity,null);
  type('tax-category','passenger');
  assert.equal(seat.getAttribute('aria-invalid'),'true');
  type('tax-category','special');
  type('model','테스트 승용차');
  assert.equal(seat.getAttribute('aria-invalid'),'true');
  api.reset();
  assert.equal(seat.value,'');
  type('tax-seatingCapacity','0');
  assert.equal(seat.getAttribute('aria-invalid'),'true');
  type('tax-seatingCapacity','5');
  api.populate(form,false,{trailerZero:true});
  assert.equal(seat.value,'5');
  assert.equal(api.read().seatingCapacity,5);
});
