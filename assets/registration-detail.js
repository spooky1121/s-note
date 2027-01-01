// Evidence for the current owner's vehicle only. The vehicle draft already
// tracks detail-* controls and restores them across ordinary media renders.
(() => {
  'use strict';
  const by = id => document.getElementById(id), anchor = by('detail-vin-autofill');
  if (!anchor || !window.SnoteRegistrationTaxReview || window.SnoteRegistrationDetail) return;
  const toggle = document.createElement('button'), panel = document.createElement('section');
  toggle.id = 'detail-registration-extract';
  toggle.className = 'vehicle-vin-autofill';
  toggle.type = 'button';
  toggle.textContent = '자동차 등록증 추출';
  toggle.hidden = true;
  panel.id = 'detail-registration-evidence';
  panel.className = 'whole';
  panel.setAttribute('aria-label','자동차 등록증 추출');
  panel.innerHTML = '<div class="registration-primary"><label>등록증 차명<input id="detail-evidence-model" maxlength="85" autocomplete="off"></label>'+
    '<label>차량 형식<output id="detail-evidence-format"></output></label><label>제작연월<output id="detail-evidence-month"></output></label></div>';
  anchor.parentNode.append(toggle);
  anchor.closest('.vehicle-vin-field').after(panel);
  const prefix = 'detail-evidence-';
  const field = key => by(({registrationFormat:'detail-registration-format',manufactureYearMonth:'detail-manufacture-year-month'})[key] || prefix+key);
  const review = SnoteRegistrationTaxReview.create(panel.firstElementChild,field,prefix);
  const control = k => field('tax-'+k);
  control('title').textContent = '등록증 인식값 확인 및 수정';
  const inputs = Object.fromEntries(Object.keys(review.read()).map(k=>[k,k==='name'?field('model'):control(k)]).filter(([,el])=>el));
  const dateKeys = ['modelYear','firstRegistrationDate'];
  const norm = value => String(value ?? '').normalize('NFKC').replace(/\s/g,'').toUpperCase();
  let owner, initial, initialInput, assisted=false;
  function allowed(){
    return owner && snoteVehicleSameView(owner) && ['admin','dealer'].includes(currentUser?.role) &&
      !window.SnoteSharedVehicleDetail?.active() && canManageCar(owner.car);
  }
  function expand(open){
    panel.hidden = !(open && allowed());
    toggle.setAttribute('aria-expanded',String(!panel.hidden));
  }
  toggle.setAttribute('aria-controls',panel.id);
  toggle.onclick = () => {
    if (!allowed()) return;
    expand(panel.hidden);
    updateVehicleVINAction();
    if (!panel.hidden) panel.scrollIntoView({block:'nearest'});
  };
  function sync(){
    field('format').textContent = field('registrationFormat').value || '미입력';
    field('month').textContent = field('manufactureYearMonth').value || '미입력';
    field('model').dispatchEvent(new Event('change'));
  }
  for (const k of ['registrationFormat','manufactureYearMonth'])field(k).addEventListener('input',sync);
  function reset(){
    owner=initial=initialInput=null;assisted=false;
    toggle.hidden=true;
    expand(false);
    field('model').value='';
    field('format').textContent=field('month').textContent='';
    review.reset();
  }
  function bind(car){
    const view=snoteVehicleViewContext();
    if (!view || view.car!==car || isAccountant() || window.SnoteSharedVehicleDetail?.active())return reset();
    if (owner && snoteVehicleSameView(owner) && snoteVehicleHasChanges())return;
    if (!snoteVehicleSameView(owner))reset();
    owner=view;
    if (!allowed())return reset();
    const saved=car.registrationEvidence||{};
    review.reset();
    for(const [key,input] of Object.entries(inputs))input.value=saved[key]??(dateKeys.includes(key)?car.registrationDates?.[key]:null)??'';
    sync();
    initial=review.read();
    initialInput=new Map(Object.values(inputs).map(input=>[input,input.value]));
    toggle.hidden=false;
  }
  function update(visible){
    toggle.hidden=!visible||!allowed();
    if(toggle.hidden)expand(false);
    return !panel.hidden&&Object.entries(review.read()).some(([key,v])=>key!=='manufactureYear'&&(v===''||v==null));
  }
  // A quote can open directly from the current draft before patch() runs.
  function needsComparison(car){
    return assisted && owner?.car===car && !!allowed();
  }
  function patch(car){
    if(!allowed()||car!==owner.car||!initial)return null;
    const data=review.read(), changes={};
    for(const [key,value] of Object.entries(data))if(value!==initial[key])changes[key]=value;
    // Invalid text can normalize back to the original empty value. Check
    // the actual inputs, while leaving untouched legacy records alone.
    const changed=Object.keys(changes);
    if(!changed.length&&!Object.values(inputs).some(input=>initialInput.get(input)!==input.value))return null;
    const invalid=[...review.panel.querySelectorAll('[aria-invalid=true]')].find(input=>initialInput.get(input)!==input.value);
    if(invalid||!review.confirmed()){
      expand(true);
      invalid?.focus();
      throw Error('자동차 등록증 추출 항목의 형식과 상충값을 확인해 주세요.');
    }
    // The shared format control can be the only change on a legacy car.
    // Preserve its comparison marker without touching the purchase record.
    if(!changed.length||!car.registrationEvidence&&!changed.some(k=>inputs[k])&&
       !(assisted&&changes.format))return null;
    const result={...car.registrationEvidence,...changes};
    if(assisted)result.assisted=true;
    // Format and production month are shared with the existing edit form.
    // Include them even when the scan confirmed an already filled control.
    for(const key of ['format','manufactureYearMonth'])if(data[key])result[key]=data[key];
    const patch={registrationEvidence:result};
    // Comparison and quotes prefer registrationDates. Merge only the two
    // edited fields, preserving the original acquisition and tax record.
    for(const key of dateKeys)if(Object.hasOwn(changes,key)){
      patch.registrationDates??={...car.registrationDates};
      patch.registrationDates[key]=changes[key]||null;
    }
    return patch;
  }
  function populate({data,derived,assisted:compared},zero){
    if(!allowed())return false;
    if(compared)assisted=true;
    const before=review.read(), kept=Object.entries(inputs).filter(([,input])=>input.value!=='').map(([k,input])=>[k,input.value]);
    review.populate(data,zero,derived);
    if(data.model)field('model').value=data.model;
    let conflict=!!data.conflicts?.length;
    for(const [key,value] of kept){
      if(inputs[key].value&&norm(value)!==norm(inputs[key].value))conflict=true;
      inputs[key].value=value;
    }
    if(conflict)control('conflict').hidden=false;
    sync();expand(true);
    const after=review.read();
    return {changed:JSON.stringify(before)!==JSON.stringify(after),conflict};
  }
  async function prepare(fields){
    if(!allowed()||!fields.taxEvidence||typeof fields.taxEvidence!=='object')return null;
    return SnoteRegistrationCatalog.enrich(SnoteRegistrationComparison.reviewFields(fields));
  }
  // Never identify a vehicle by trim, format or dates. Every supplied ID
  // must identify precisely this saved vehicle before an automatic write.
  function verified(car,fields,identityCheck){
    if(identityCheck==='mismatch')return false;
    const identifiers=identityCheck==='match'?car:fields;
    let matches=0;
    for(const key of ['plate','vin']){
      if(!identifiers[key])continue;
      const normalize=key==='plate'?snote334PlateKey:norm;
      const value=normalize(identifiers[key]);
      if(!zc77Valid(key,value)||normalize(car[key])!==value)return false;
      if(cars.some(row=>row!==car&&normalize(row[key])===value))return false;
      matches++;
    }
    return matches>0;
  }
  reset();
  for(const event of ['snote:auth-reset','pagehide'])window.addEventListener(event,reset);
  window.SnoteRegistrationDetail=Object.freeze({bind,update,reset,populate,patch,prepare,verified,sync,needsComparison});
})();
