'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {JSDOM} = require('./encar/node_modules/jsdom');
const createUI = require('../assets/quote-transfer-ui.js');

function setup(t, options = {}) {
  const rows = ['acquisition','bond'].map(key =>
    '<tr><td></td><td></td><td><input id="quote-' + key + '" aria-label="' + key + '"></td></tr>');
  const {window} = new JSDOM('<details id="quote-transfer-details"></details><table>' + rows.join('') + '</table>', {runScripts:'outside-only'});
  const {document} = window;
  const registry = {
    regions:['가상도'], versions:{eco:options.ecoVersion || 'eco-v1',bond:'bond-v1'},
    matchEco:options.matchEco || (input => ({status:input.model === '가상차' && input.technology === 'BEV' ? '가능' : '확인 필요',reason:'합성 자료'})),
    calculateBond:options.calculateBond || (input => ({
      faceWon:input.region === '가상도' ? 500000 : null,
      costWon:input.bank.verified && input.region === '가상도' ? 13000 : null,reason:'합성 자료'
    }))
  };
  const ui = createUI(document,options.tax || (() => import('../assets/quote-transfer.mjs')), options.rules || (async () => ({
    loadQuoteRegistry:async () => registry,
    calculateBankCost:(face,bank) => ({costWon:bank.verified ? face-bank.resaleWon+bank.feeWon : null, reason:'합성 자료'})
  })));
  t.after(() => { ui.reset(); window.close(); });
  const get = key => document.getElementById(key.startsWith('quote-') ? key : 'quote-transfer-' + key);
  function input(key, value) {
    const control = get(key);
    if (control.type === 'checkbox') control.checked = value;
    else control.value = value;
    control.dispatchEvent(new window.Event('input',{bubbles:true}));
  }
  return {ui,window,get,input};
}

test('draft uses registration evidence only, keeps both customer dates independent and skips unconfirmed EV relief', async t => {
  const {ui,get,input,window} = setup(t);
  const car = Object.freeze({
    plate:'private-plate', inventoryAcquisitionTax:{acquiredOn:'2027-01-01',standardWon:45000000},
    registrationFormat:'old', registrationDates:{modelYear:2025},
    registrationEvidence:Object.freeze({make:'가상사',name:'가상차',category:'passenger',use:'private',seatingCapacity:5,displacementCc:0})
  });
  await ui.start({car,identity:{registrationFormat:'draft'},saleWon:20000000});
  assert.equal(get('format').value,'draft');
  assert.equal(get('modelYear').value,'2025');
  assert.equal(get('cc').value,'0');
  assert.equal(get('seats').value,'5');
  for (const key of ['acquiredOn','transferDate','standardWon','region','quote-bond-face']) {
    assert.equal(get(key).value,'');
  }
  assert.equal(ui.snapshot().taxWon,1400000);
  assert.equal(get('quote-bond').value,'225,818');
  assert.equal(ui.snapshot().evStatus,'확인 필요');
  input('acquiredOn','2027-03-03');
  input('standardWon','15,000,000');
  input('standardConfirmed',true);
  assert.equal(ui.snapshot().taxWon,1400000);
  input('transferDate','2027-03-04');
  input('technology','BEV');
  assert.equal(get('quote-ev-status').hidden,true);
  assert.equal(ui.snapshot().taxWon,1400000);
  input('vatWon','2,000,000');
  assert.equal(ui.snapshot().taxWon,1400000);
  input('vatConfirmed',true);
  assert.equal(ui.snapshot().taxWon,1400000);
  ui.setSale(22000000);
  assert.equal(get('vatConfirmed').checked,false);
  assert.equal(ui.snapshot().taxWon,1540000);
  input('legalException',true);
  assert.equal(ui.snapshot().taxWon,1540000);
  assert.equal(get('standardConfirmed').checked,false);
  assert.equal(ui.snapshot().basis.transferDate,'2027-03-04');
  assert(!JSON.stringify(ui.snapshot()).includes('private-plate'));
  assert.equal(ui.snapshot().versions.eco,'eco-v1');
  let saves = 0;
  window.snoteDownloadQuoteBasis = () => saves++;
  get('save-basis').click();
  assert.equal(saves,1);
});

test('editable amounts retain zero and can be restored independently, bank terms must match the new face amount', async t => {
  const {ui,get,input} = setup(t);
  await ui.start({saleWon:20000000});
  input('region','가상도');
  assert.equal(ui.snapshot().faceWon,500000);
  assert.equal(ui.snapshot().bondWon,225818);
  input('resaleWon','487000');
  input('feeWon','0');
  input('bankVerified',true);
  assert.equal(ui.snapshot().comparison.bankCost.costWon,13000);
  input('quote-bond-face','600000');
  assert.equal(get('bankVerified').checked,false);
  assert.equal(ui.snapshot().comparison.bankCost.costWon,null);
  input('bankVerified',true);
  assert.equal(ui.snapshot().comparison.bankCost.costWon,113000);
  input('quote-bond','0');
  input('quote-acquisition','0');
  input('saleWon','12345678');
  assert.equal(ui.snapshot().bondWon,0);
  assert.equal(ui.snapshot().taxWon,0);
  assert.equal(get('quote-acquisition').value,'0');
  assert.equal(get('quote-acquisition').nextElementSibling.hidden,true);
  get('quote-acquisition').closest('tr').querySelector('button').click();
  assert.equal(ui.snapshot().taxWon,864197);
  assert.equal(get('quote-acquisition').nextElementSibling.hidden,true);
  assert.equal(ui.snapshot().bondWon,0);
  get('quote-bond-face').closest('tr').querySelector('button').click();
  assert.equal(ui.snapshot().faceWon,500000);
  assert.equal(ui.snapshot().bondWon,0);
  input('quote-bond','');
  assert.equal(ui.snapshot().bondWon,null);
  input('quote-bond','-1000');
  assert.equal(ui.snapshot().bondWon,null);
  ui.reset();
  assert.equal(ui.snapshot(),null);
  assert.equal(get('details').childElementCount,0);
  await ui.start({saleWon:5000000});
  assert.deepEqual(ui.snapshot().manual,{});
  assert.equal(get('quote-acquisition').parentElement.querySelectorAll('.snote-quote-unknown').length,1);
});

test('late results cannot repopulate a closed quote or supersede a newer one', async t => {
  let resolve, calls = 0;
  const pending = new Promise(done => { resolve = done; });
  const {ui,input} = setup(t,{tax:async () => ({
    lookupQuoteStandard:() => ++calls === 1 ? pending : Promise.resolve({taxWon:2500}),
    calculateQuoteTransfer:(_,lookup) => ({taxWon:lookup?.taxWon ?? null, reason:'합성 자료'})
  })});
  const first = ui.start({saleWon:100000});
  await new Promise(done => setImmediate(done));
  await ui.start({saleWon:150000});
  assert.equal(ui.snapshot().comparison.assessment.taxWon,2500);
  resolve({taxWon:3000});
  assert.equal(await first,null);
  assert.equal(ui.snapshot().comparison.assessment.taxWon,2500);
  input('format','수정');
  assert.equal(ui.snapshot().comparison.assessment.taxWon,null);
  input('quote-acquisition','0');
  await new Promise(done => setTimeout(done,350));
  assert.equal(ui.snapshot().taxWon,0);
  assert.equal(ui.snapshot().estimated.taxWon,10500);
});

test('unavailable engines keep spreadsheet amounts while preserving manual edits', async t => {
  const unavailable = async () => { throw Error('synthetic offline state'); };
  const {ui,input} = setup(t,{tax:unavailable,rules:unavailable});
  await ui.start({saleWon:10000});
  assert.deepEqual(ui.snapshot().estimated,{taxWon:700,faceWon:null,bondWon:7745});
  input('quote-acquisition','1,000');
  input('quote-bond','0');
  assert.equal(ui.snapshot().taxWon,1000);
  assert.equal(ui.snapshot().bondWon,0);
});

test('official valuation arriving after a bank confirmation invalidates proceeds for another face value', async t => {
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  const {ui,get,input} = setup(t, {
    tax:async () => ({
      lookupQuoteStandard:() => pending,
      calculateQuoteTransfer:(_,lookup) => ({baseWon:lookup?.baseWon ?? 12000000,reason:'합성 자료'})
    }),
    calculateBond:input => ({faceWon:input.baseWon / 20, costWon:input.bank.verified ? 12000 : null, reason:'합성 자료'})
  });
  const ready = ui.start({saleWon:12000000});
  await new Promise(resolve => setImmediate(resolve));
  input('bankVerified',true);
  assert.equal(ui.snapshot().faceWon,600000);
  assert.equal(ui.snapshot().comparison.bankCost.costWon,12000);
  finish({baseWon:16000000});
  await ready;
  assert.equal(ui.snapshot().faceWon,800000);
  assert.equal(get('bankVerified').checked,false);
  assert.equal(ui.snapshot().comparison.bankCost.costWon,null);
});

test('registry periods use acquisition for the tax indicator and registration for the bond',async t=>{
  let bondStatus;
  const {ui,input}=setup(t,{
    matchEco:r=>({status:r.transferDate<'2027-05-01'?'가능':'불가능',reason:'합성 기준'}),
    calculateBond:r=>{bondStatus=r.ecoStatus;return {reason:'합성'};}
  });
  await ui.start({saleWon:30000000});
  input('acquiredOn','2027-04-30');input('transferDate','2027-05-01');input('technology','BEV');
  assert.equal(ui.snapshot().evStatus,'유력');
  assert.equal(bondStatus,'불가능');
  input('technology','HEV');
  assert.equal(ui.snapshot().evStatus,'불가능');
  input('technology','FCEV');
  assert.equal(ui.snapshot().evStatus,'확인 필요');
});

test('only a confirmed registry row in the verified period reduces tax, with no duplicate manual relief',async t=>{
  const {default:manifest}=await import('../assets/quote-rules/manifest.mjs');
  const {ui,input,window}=setup(t,{ecoVersion:manifest.eco,matchEco:v=>({
    effectiveFrom:'2026-12-18',excludedFrom:null,status:v.tires || '확인 필요',technology:'BEV',source:'합성 제원표',reason:'합성'
  })});
  await ui.start({saleWon:30000000});
  input('category','passenger'); input('use','private'); input('technology','BEV');
  input('make','테슬라'); input('name','Model 3 Long Range');
  input('acquiredOn','2026-12-31');
  for (const status of ['유력','확인 필요','불가능']) {
    input('tires',status);
    assert.equal(ui.snapshot().taxWon,2100000);
    assert.equal(ui.snapshot().tax.discountWon,0);
  }
  input('tires','가능');
  assert.equal(ui.snapshot().evStatus,'확정');
  assert.equal(ui.snapshot().taxWon,700000);
  const label=window.document.createElement('input');
  label.id='quote-stamp-label';
  window.document.body.append(label);
  label.value='전기차 감면액';ui.syncDeduction();
  assert.equal(ui.snapshot().taxWon,2100000);
  label.value='증지대';ui.syncDeduction();
  ui.setSale(10000000);
  assert.equal(ui.snapshot().taxWon,0);
  assert.equal(ui.snapshot().tax.discountWon,700000);
  input('acquiredOn','2027-01-01');
  assert.equal(ui.snapshot().taxWon,0);
  ui.setSale(40000000);
  assert.equal(ui.snapshot().taxWon,1900000);
  assert.equal(ui.snapshot().bondWon,444000);
  assert.equal(ui.snapshot().evStatus,'확정');
  input('transferDate','2026-12-31');
  assert.equal(ui.snapshot().taxWon,2800000);
  assert.equal(ui.snapshot().evStatus,'확인 필요');
  const text = window.document.querySelector('.snote-transfer-result').textContent;
  assert.match(text,/이전등록일이 고객 취득일보다 빠릅니다/);
  assert.doesNotMatch(text,/확인 필요/);
  assert.equal(ui.snapshot().basis.acquiredOn,'2027-01-01');
  assert.equal(ui.snapshot().bondWon,444000);
  input('transferDate','2027-01-01');
  assert.equal(ui.snapshot().taxWon,1900000);
  for(const value of ['전기차 감면','전기차 취득세 감면','전기 자동차 취득세 감면액','ＥＶ 취득세 감면 금액',
    '전기차 세금 감면','전기차 감면 90만원','전기차 감면 -900,000원','전기차 감면(취득세)','전기차(취득세) 감면','전기차 감면분']){
    label.value=value;ui.syncDeduction();
    assert.equal(ui.snapshot().taxWon,2800000);
    assert.equal(ui.snapshot().tax.discountWon,0);
    label.value='할인';ui.syncDeduction();
    assert.equal(ui.snapshot().taxWon,1900000);
  }
  for(const value of ['차량 할인','취득세 감면','전기차 할인','전기차 감면 확인비','전기차 감면 2회 확인','하이브리드 감면','공채 감면','감면','수수료']){
    assert.equal(ui.isEvReliefLabel(value),false);
  }
  input('acquiredOn','2027-01-02');
  assert.equal(ui.snapshot().taxWon,2800000);
  assert.equal(ui.snapshot().evStatus,'확인 필요');
  input('transferDate','');
  assert.equal(ui.snapshot().evStatus,'확정');
  assert.equal(ui.snapshot().taxWon,1900000);
  input('acquiredOn','2030-01-01');
  assert.equal(ui.snapshot().evStatus,'유력');
  assert.equal(ui.snapshot().taxWon,2800000);
  input('saleWon','');
  assert.equal(ui.snapshot().taxWon,null);
  assert.equal(ui.snapshot().bondWon,null);
});

test('an inferred registration needs fresh original comparison before BEV relief, and the comparison cannot replace legal eligibility',async t=>{
  const {default:manifest}=await import('../assets/quote-rules/manifest.mjs');
  const {ui,input,get}=setup(t,{ecoVersion:manifest.eco,matchEco:v=>({
    effectiveFrom:'2026-12-18',excludedFrom:null,status:v.tires || '가능',technology:'BEV',source:'합성 제원표',reason:'합성'
  })});
  const car={registrationEvidence:{assisted:true,make:'테슬라',name:'Model 3 Long Range',format:'003',
    category:'passenger',use:'private',technology:'BEV'}};
  const open=async()=>{await ui.start({saleWon:40000000,car});input('acquiredOn','2027-01-01');};
  await open();
  const check=(won,discount)=>{
    assert.equal(ui.snapshot().taxWon,won);
    assert.equal(ui.snapshot().tax.discountWon,discount);
    assert.equal(ui.snapshot().bondWon,444000);
  };
  check(2800000,0);
  assert.equal(ui.snapshot().eco.pendingComparison,true);
  input('registrationCompared',true);
  check(1900000,900000);
  input('tires','유력');
  check(2800000,0);
  input('tires','가능');
  for(const key of ['name','make','format','model','technology']){
    input('registrationCompared',true);
    check(1900000,900000);
    input(key,get(key).value);
    assert.equal(get('registrationCompared').checked,false);
    check(2800000,0);
  }
  input('registrationCompared',true);
  await open();
  check(2800000,0);
  await ui.start({saleWon:40000000});
  assert.equal(get('registrationCompared'),null);
});

test('shared and unsaved assisted quotes need fresh comparison without reading private evidence',async t=>{
  const {default:manifest}=await import('../assets/quote-rules/manifest.mjs');
  const {ui,input,get,window}=setup(t,{ecoVersion:manifest.eco,matchEco:()=>({
    effectiveFrom:'2026-12-18',excludedFrom:null,status:'가능',technology:'BEV',source:'합성 제원표'
  })});
  const open=async(car,identity=car)=>{
    await ui.start({car,identity,saleWon:40000000});
    for (const [key,value] of Object.entries({technology:'BEV',category:'passenger',use:'private',acquiredOn:'2027-01-01'}))
      input(key,value);
  };
  function check(tax){
    assert.equal(ui.snapshot().taxWon,tax);
    assert.equal(ui.snapshot().bondWon,444000);
  }
  // Shared document projections intentionally omit the registration record.
  const shared=Object.freeze({id:'sc:00000000-0000-4000-8000-000000000001',make:'테슬라',model:'Model 3 Long Range'});
  await open(shared);
  check(2800000);
  assert.equal(ui.snapshot().eco.pendingComparison,true);
  input('registrationCompared',true);
  check(1900000);
  input('acquiredOn','2030-01-01');
  check(2800000);
  await open(shared);
  check(2800000);
  assert.equal(get('registrationCompared').checked,false);

  const car=Object.freeze({id:'owned',make:shared.make,model:shared.model,
    costs:Object.freeze({acquisitionTax:0}),inventoryAcquisitionTax:Object.freeze({mode:'confirmed'})});
  const detail=window.document.createElement('section');
  detail.innerHTML='<div id="zc-auto-reg-overlay"><div class="zc71-fields"></div></div>'+
    ['model','registrationFormat','manufactureYearMonth'].map(k=>'<input id="zc-auto-reg-'+k+'">').join('')+
    '<div class="vehicle-vin-field"><button id="detail-vin-autofill"></button></div>'+
    '<input id="detail-registration-format"><input id="detail-manufacture-year-month">';
  window.document.body.append(detail);
  const view={car};
  Object.assign(window,{currentUser:{role:'dealer'},snoteVehicleViewContext:()=>view,
    snoteVehicleSameView:v=>v===view,canManageCar:row=>row===car,isAccountant:()=>false});
  for(const script of ['registration-tax-review','registration-detail']){
    window.eval(require('node:fs').readFileSync(require.resolve('../assets/'+script+'.js'),'utf8'));
  }
  const api=window.SnoteRegistrationDetail;
  api.bind(car);
  const field=detail.querySelector('#detail-registration-format');
  field.value='EX-3';
  // The main form owns the format. The separate review may have no other edits.
  api.populate({data:{registrationFormat:field.value},assisted:true});
  await open(car,{...car,registrationFormat:field.value});
  check(2800000);
  assert.equal(get('registrationCompared').checked,false);
  input('registrationCompared',true);
  check(1900000);
  const patch=api.patch(car);
  assert.equal(patch.registrationEvidence.assisted,true);
  assert.equal(patch.registrationEvidence.format,'EX-3');
  assert.deepEqual(Object.keys(patch),['registrationEvidence']);
  api.reset();
  await open({...car,...patch});
  check(2800000);
  await open(car);
  assert.equal(get('registrationCompared'),null);
  check(1900000);
  assert.equal(car.costs.acquisitionTax,0);
  assert.equal(car.inventoryAcquisitionTax.mode,'confirmed');
});

test('the editing notice compares both sides after the same EV relief and never changes the quote',async t=>{
  const {default:manifest}=await import('../assets/quote-rules/manifest.mjs');
  const {ui,input,window}=setup(t,{ecoVersion:manifest.eco,matchEco:v=>({
    effectiveFrom:'2026-12-18',excludedFrom:null,status:v.tires||'확인 필요',technology:'BEV',source:'합성 제원표'})});
  const fee=key=>{for(const part of ['-label','']){const e=window.document.createElement('input');e.id='quote-'+key+part;window.document.body.append(e);}
    return (label,amount)=>{window.document.getElementById('quote-'+key+'-label').value=label;window.document.getElementById('quote-'+key).value=amount;ui.syncDeduction();};};
  const stamp=fee('stamp'),other=fee('fee');
  await ui.start({saleWon:20000000});
  assert.equal(ui.taxGap(),null);
  const standard=won=>{input('standardWon',String(won));input('standardConfirmed',true);};
  input('category','passenger');input('use','private');input('technology','ordinary');input('acquiredOn','2027-01-02');
  const gap=()=>{const g=ui.taxGap();return g&&[g.quoteWon,g.registeredWon,g.differenceWon];};
  const printed=()=>[ui.snapshot().taxWon,ui.snapshot().bondWon];
  standard(20000000);assert.equal(gap(),null);
  for(const [category,use,won,cause] of [['truck','private',1000000,'비영업용 화물 세율 5%'],['van','private',1000000,'비영업용 승합 세율 5%'],
    ['passenger','business',800000,'법정 영업용 승용 세율 4%'],['lightPassenger','private',800000,'비영업용 경승용 세율 4%']]){
    input('category',category);input('use',use);standard(1000000);
    assert.deepEqual(gap(),[1400000,won,won-1400000]);
    assert.deepEqual([...ui.taxGap().causes],[cause]);
    assert.equal(ui.taxGap().light,category==='lightPassenger');
    assert.deepEqual(printed(),[1400000,225818]);
  }
  input('category','passenger');input('use','private');
  // Any real difference is shown. Dropping amounts under 10 won is not one.
  standard(20000001);assert.equal(gap(),null);
  standard(20000143);assert.deepEqual(gap(),[1400000,1400010,10]);
  for(const sale of [12857150,12857279,19999999,20000136]){
    ui.setSale(sale);standard(1);assert.equal(gap(),null,String(sale));
  }
  ui.setSale(20000000);
  input('technology','BEV');input('make','테슬라');input('name','Model 3 Long Range');input('tires','가능');
  standard(30000000);
  assert.deepEqual(printed(),[500000,225818]);
  assert.deepEqual(gap(),[500000,1200000,700000]);
  assert.equal(ui.taxGap().reliefWon,900000);
  assert.deepEqual([...ui.taxGap().causes],['매매가보다 높은 시가표준액 30,000,000원']);
  input('vatWon','1818182');input('vatConfirmed',true);standard(1000000);
  assert.deepEqual(gap(),[500000,372720,-127280]);
  assert.deepEqual([...ui.taxGap().causes],['증빙 부가세 1,818,182원 제외']);
  // A standard price above the net price replaces the VAT reason.
  standard(30000000);assert.equal(ui.taxGap().causes.length,1);
  // Manual relief replaces the automatic one on both sides, also when split.
  stamp('전기차 감면','-900,000');assert.deepEqual(printed(),[1400000,225818]);assert.deepEqual(gap(),[500000,1200000,700000]);
  stamp('전기차 세금 감면','-400,000');other('EV 감면','-500,000');assert.deepEqual(gap(),[500000,1200000,700000]);
  other('EV 감면','');assert.equal(gap(),null);
  other('할인','-500,000');assert.deepEqual(gap(),[1000000,1700000,700000]);
  stamp('증지대','');
  input('tires','유력');assert.deepEqual(gap(),[1400000,2100000,700000]);assert.equal(ui.taxGap().reliefWon,0);
  input('tires','가능');input('acquiredOn','2028-03-01');standard(30000000);assert.deepEqual(gap(),[700000,1400000,700000]);
  // A manual tax, including zero, is the person's own figure.
  for(const value of ['0','1900000']){input('quote-acquisition',value);assert.equal(ui.taxGap(),null);}
  await ui.start({saleWon:20000000});assert.equal(ui.taxGap(),null);
  input('category','passenger');input('use','private');input('acquiredOn','2027-01-02');standard(30000000);
  assert.equal(ui.taxGap().differenceWon,700000);
  input('legalException',true);assert.equal(ui.taxGap(),null);
  input('legalException',false);standard(30000000);input('saleWon','');assert.equal(ui.taxGap(),null);
  ui.reset();assert.equal(ui.taxGap(),null);
});
