// The existing registration controls own the editable name, format and date.
// Keep only the extra vehicle attributes in memory until the file changes.
(() => {
  'use strict';
  const by = id => document.getElementById('zc-auto-reg-' + id);
  const fields = by('overlay')?.querySelector('.zc71-fields');
  if (!fields || window.SnoteRegistrationTaxReview) return;

  function create(fields,by,prefix) {
  const panel = document.createElement('section');
  panel.id = prefix+'tax-review';
  panel.setAttribute('aria-labelledby',prefix+'tax-title');
  panel.innerHTML = [
    '<h3 id="zc-auto-reg-tax-title">매입취득세 대조 <span>수동 확인 필요</span></h3>',
    '<p id="zc-auto-reg-tax-sources"></p>',
    '<p id="zc-auto-reg-tax-count"  role="status"></p>',
    '<p>기준가격 조회에는 차종·국산/외산·제작사·차명·형식·연료원을 사용합니다. 등록증에 없는 정보는 비워 두세요.</p>',
    '<div class="tax-review-fields">',
    '<label>차종<select id="zc-auto-reg-tax-category"><option value="">선택</option>',
    '<option value="passenger">승용</option><option value="lightPassenger">경승용</option>',
    '<option value="van">승합</option><option value="lightVan">경승합</option>',
    '<option value="truck">화물</option><option value="lightTruck">경화물</option>',
    '<option value="special">특수</option><option value="motorcycle">이륜</option></select></label>',
    '<label>국산/외산<select id="zc-auto-reg-tax-origin"><option value="">선택</option>',
    '<option value="domestic">국산</option><option value="imported">외산</option></select></label>',
    '<label>제작사<input id="zc-auto-reg-tax-make" maxlength="70" autocomplete="off"></label>',
    '<label>연료원<input id="zc-auto-reg-tax-fuel" maxlength="40" autocomplete="off"></label>',
    '<label>용도<select id="zc-auto-reg-tax-use"><option value="">선택</option>',
    '<option value="private">비영업용</option><option value="business">영업용</option></select></label>',
    '<label>최초 제작연도<input id="zc-auto-reg-tax-manufactureYear" inputmode="numeric" maxlength="4" placeholder="YYYY" autocomplete="off"></label>',
    '<label>모델연도<input id="zc-auto-reg-tax-modelYear" inputmode="numeric" maxlength="4" placeholder="YYYY" autocomplete="off"></label>',
    '<label class="tax-review-wide">최초등록일<input type="date" id="zc-auto-reg-tax-firstRegistrationDate" min="1900-01-01" max="2099-12-31" autocomplete="off"></label>',
    '<label>원동기 형식<input id="zc-auto-reg-tax-engineType" maxlength="20" autocomplete="off"></label>',
    '<label>승차정원 (명)<input id="zc-auto-reg-tax-seatingCapacity" inputmode="numeric" maxlength="2" autocomplete="off"></label>',
    '<label>최대적재량 (kg)<input id="zc-auto-reg-tax-maxPayloadKg" inputmode="numeric" maxlength="5" autocomplete="off"></label>',
    '<label>배기량 (cc)<input id="zc-auto-reg-tax-displacementCc" inputmode="numeric" maxlength="5" autocomplete="off"></label>',
    '<label>차량총중량 (kg)<input id="zc-auto-reg-tax-grossWeightKg" inputmode="numeric" maxlength="5" autocomplete="off"></label>',
    '<label class="tax-review-wide">제원관리번호<input id="zc-auto-reg-tax-specManagementNumber" maxlength="22" autocomplete="off" spellcheck="false"></label>',
    '</div><label id="zc-auto-reg-tax-conflict" hidden><input id="zc-auto-reg-tax-resolved" type="checkbox"> 등록증에서 서로 다른 값이 감지됐습니다. 원본 대조와 직접 수정을 마쳤습니다.</label><p id="zc-auto-reg-tax-zero" hidden>최대적재량이 0kg으로 보입니다. 원본을 확인하고 직접 입력하세요.</p><p id="zc-auto-reg-tax-note"  role="status"></p>'
  ].join('').replaceAll('zc-auto-reg-',prefix);
  fields.after(panel);
  const control = key => by('tax-' + key);
  const year = raw => /^(?:19|20)\d{2}$/.test(raw) ? String(raw) : '';
  const printedYear = () => year(by('manufactureYearMonth').value.slice(0,4));
  const text = (raw, size) => typeof raw === 'string' && raw.length <= size ? raw.trim() : '';
  const touched = new Set();
  const compared = {category:'차종', origin:'국산/외산', use:'용도', manufactureYear:'최초 제작연도', modelYear:'모델연도',
    firstRegistrationDate:'최초등록일', specManagementNumber:'제원관리번호', seatingCapacity:'승차정원',
    maxPayloadKg:'최대적재량', displacementCc:'배기량', grossWeightKg:'총중량'};
  const ranges = {seatingCapacity:[1,60], maxPayloadKg:[0,60000], displacementCc:[50,20000], grossWeightKg:[300,60000]};
  function measured(value, [min,max]) {
    if (typeof value === 'string' && /^\d{1,5}$/.test(value)) value = Number(value);
    return Number.isInteger(value) && value >= min && value <= max ? value : null;
  }
  const spec = value => /^(?:[A-Z]?\d{2,3}-\d-\d{5}-\d{4}-\d{4}|[1-9][A-HJ-NPR-Z]\d-2-\d{5}-\d{4}-4[1-4]\d{2}|0\d[A-HJ-NPR-Z]-2-\d{5}-\d{4}-[1-4][1-4]\d{2})$/.test(text(value,22)) ? value.trim() : '';
  function engine(raw) {
    const value = text(raw,20);
    if (/^\d$/.test(value)) return value;
    const axles = /^([A-Z0-9]{2,4})\(전축\) ([A-Z0-9]{2,4})\(후축\)$/.exec(value);
    if (axles && axles.slice(1).every(part => /[A-Z]/.test(part) && /\d/.test(part))) return value;
    return /^[A-Z0-9-]{1,10}(?: [A-Z0-9]{1,4})?$/i.test(value)
      && (/[A-Z]/i.test(value) || /^\d{3}(?: \d{3})?$/.test(value)) ? value : '';
  }

  function category(value) {
    const type = /^(경형|경|소형|중형|대형)?(승용|승합|화물|특수|이륜)(?:자동차|차)?$/.exec(text(value,20).replace(/\s/g,''));
    if (!type) return '';
    const types = type[1]?.startsWith('경')
      ? {승용:'lightPassenger', 승합:'lightVan', 화물:'lightTruck', 이륜:'motorcycle'}
      : {승용:'passenger', 승합:'van', 화물:'truck', 특수:'special', 이륜:'motorcycle'};
    return types[type[2]] || '';
  }
  // Display a confirmed trailer marking, but never forward zero as a
  // passenger count to the tax, bond or training interfaces.
  let trailerCode='';
  function displayZero(){
    return !!trailerCode&&control('category').value==='special'&&
      control('specManagementNumber').value===trailerCode&&
      /(?:트레일러|trailer)$/i.test(by('model').value.trim());
  }
  function note() {
    const data = read();
    if(data.maxPayloadKg!=null)control('zero').hidden=true;
    // A year derived from the printed month is not a seventeenth independent field.
    const count = Object.entries(data).filter(([key,v]) => key !== 'manufactureYear' && v != null && v !== '').length;
    control('count').textContent = '등록증 차량 정보 ' + count + '/16개 입력 · 원본 대조 필요';
    let invalid = false;
    for (const key of ['manufactureYear','modelYear','firstRegistrationDate','engineType','specManagementNumber',...Object.keys(ranges)]) {
      const input = control(key);
      const mark=key==='seatingCapacity'&&input.value==='0'&&displayZero();
      const bad = !mark && !!input.value && (data[key] == null || data[key] === '');
      if (bad) invalid = true;
      input.setAttribute('aria-invalid', String(bad));
    }
    const mismatch = data.manufactureYear && printedYear() && data.manufactureYear !== printedYear();
    control('note').textContent = [
      data.modelYear && !data.manufactureYearMonth && '모델연도만으로는 제작월을 알 수 없어 제작연월은 자동으로 채우지 않습니다.',
      mismatch ? '제작연월과 제작연도가 다릅니다. 등록증을 다시 확인하세요.' : '제작연도가 없으면 모델연도를 적용합니다. 최초등록일은 경과연수에 쓰지 않습니다.',
      invalid && '표시된 항목은 형식이나 범위를 확인해 주세요. 올바른 값만 반영됩니다.'
    ].filter(Boolean).join(' ');
  }
  function populate(data,zeroCandidate=false,derived={}) {
    control('sources').textContent=[derived.manufacturer&&'제작사 · '+derived.manufacturer,
      derived.origin&&'국산/외산 · '+derived.origin,
      derived.modelYear&&'모델연도 · '+derived.modelYear,
      derived.specifications&&'제원 보완 · '+derived.specifications].filter(Boolean).join(' / ');
    control('zero').hidden=!zeroCandidate;
    control('conflict').hidden=!data?.conflicts?.length;
    control('resolved').checked=false;
    const e = data || {};
    const values = {
      category:category(e.vehicleType),
      origin:e.origin === '국산' ? 'domestic' : e.origin === '외산' ? 'imported' : '',
      make:text(e.manufacturer,70), fuel:text(e.fuelType,40),
      use:['자가용','비영업용','비사업용'].includes(e.usage) ? 'private' : ['사업용','영업용'].includes(e.usage) ? 'business' : '',
      manufactureYear:touched.has(by('manufactureYearMonth')) ? printedYear() : year(e.manufactureYear) || printedYear(),
      modelYear:year(e.modelYear), firstRegistrationDate:/^(?:19|20)\d{2}-\d{2}-\d{2}$/.test(e.firstRegistrationDate) ? e.firstRegistrationDate : '',
      engineType:engine(e.engineType), specManagementNumber:spec(e.specManagementNumber)
    };
    for (const [key, range] of Object.entries(ranges)) values[key] = measured(e[key], range) ?? '';
    trailerCode=derived.trailerZero===true&&e.seatingCapacity===0&&values.category==='special'&&
      /^[1-9][A-HJ-NPR-Z]\d-2-\d{5}-\d{4}-4[1-4]\d{2}$/.test(values.specManagementNumber)
      ? values.specManagementNumber : '';
    if(trailerCode)values.seatingCapacity=0;
    // A typed value always stays. Report where the photo reads differently so
    // the caller can ask for the original. Names and fuels have many accepted
    // spellings, so only codes, dates, counts and fixed choices are compared.
    const kept=[];
    for (const [key, value] of Object.entries(values)) {
      const input = control(key);
      if (!touched.has(input)) { input.value = value; continue; }
      if (key==='manufactureYear' && !year(e.manufactureYear)) continue;
      const label=compared[key], same=x=>String(x).normalize('NFKC').replace(/\s/g,'').toUpperCase();
      if (label && value!=='' && input.value.trim() && same(input.value)!==same(value))
        kept.push({input, label, read:input.tagName==='SELECT' ? [...input.options].find(o=>o.value===value)?.textContent||value : String(value)});
    }
    note();
    return kept;
  }
  function reset({keepEdits=false}={}) {
    if(!keepEdits)touched.clear();
    else touched.delete(control('resolved'));
    populate(null);
    if(!touched.size){
      control('manufactureYear').value = '';
      control('count').textContent = '등록증 차량 정보 16개 항목 · 원본 대조 필요';
    }
    return touched.size>0;
  }
  function read() {
    return {
      name:by('model').value.trim(), format:by('registrationFormat').value.trim(),
      manufactureYearMonth:/^(?:19|20)\d{2}-(?:0[1-9]|1[0-2])$/.test(by('manufactureYearMonth').value) ? by('manufactureYearMonth').value : '',
      modelYear:year(control('modelYear').value),
      firstRegistrationDate:control('firstRegistrationDate').validity.valid ? control('firstRegistrationDate').value : '',
      engineType:engine(control('engineType').value), specManagementNumber:spec(control('specManagementNumber').value),
      ...Object.fromEntries(Object.entries(ranges).map(([key,range]) => [key,measured(control(key).value,range)])),
      category:control('category').value, origin:control('origin').value,
      make:control('make').value.trim(), fuel:control('fuel').value.trim(),
      use:control('use').value, manufactureYear:year(control('manufactureYear').value)
    };
  }
  for (const type of ['input','change']) {
    panel.addEventListener(type, event => { touched.add(event.target); note(); });
    for (const key of ['model','registrationFormat']) by(key).addEventListener(type, note);
    by('manufactureYearMonth').addEventListener(type, () => {
      touched.add(by('manufactureYearMonth'));
      if (!touched.has(control('manufactureYear'))) control('manufactureYear').value = printedYear();
      note();
    });
  }
  reset();
  function confirmed(){
    if(!control('conflict').hidden&&!control('resolved').checked){control('resolved').focus();return false;}
    const made=control('manufactureYear').value;
    return (!made||year(made)) && !(made&&printedYear()&&made!==printedYear());
  }
  return Object.freeze({panel,reset,populate,read,confirmed});
  }
  window.SnoteRegistrationTaxReview = Object.freeze({...create(fields,by,'zc-auto-reg-'),create});
})();
