// A draft exists only while this customer's quote is open.
((create) => {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = create;
  else window.SnoteQuoteTransferUI = create(document,
    () => import('./quote-transfer.mjs?v=2.425'),
    () => import('./quote-registry.mjs?v=2.425'));
})(function createQuoteTransferUI(document, loadTax, loadRules) {
  'use strict';
  const get = id => document.getElementById(id);
  const unknown = '확인 필요';
  const use = {private:'비영업용', business:'법정 영업용'};
  const categories = {passenger:'승용', lightPassenger:'경승용', van:'승합', lightVan:'경승합', truck:'화물', lightTruck:'경화물', special:'특수'};
  const technology = {ordinary:'일반 내연기관',BEV:'전기차',HEV:'하이브리드',PHEV:'플러그인 하이브리드',FCEV:'수소차',BEV_BUS:'전기버스',FCEV_BUS_TRUCK:'수소버스·화물'};
  const amounts = {taxWon:'quote-acquisition', faceWon:'quote-bond-face', bondWon:'quote-bond'};
  const sections = [
    ['고객 매매 조건', [
      ['saleWon','실제 매매가 (원)','won'], ['acquiredOn','고객 취득일','date'], ['transferDate','이전등록일','date'],
      ['region','양수인 차량 사용본거지','text','시·도 선택'], ['category','등록증상 차종',categories], ['use','등록증상 용도',use],
      ['cc','배기량 (cc)','integer'], ['seats','승차 정원 (명)','integer'], ['technology','동력 구분',technology],
      ['legalException','취득세 법정 예외 해당','checkbox']
    ]],
    ['등록증 및 시가표준액', [
      ['origin','국산 / 외산',{domestic:'국산', imported:'외산'}], ['make','제작사'], ['name','등록증 차명'], ['format','형식'],
      ['model','고시 기종명 (선택)'], ['fuel','연료'], ['manufactureYearMonth','제작연월','month'], ['manufactureYear','제작연도','integer'], ['modelYear','모델연도','integer'],
      ['history','용도 이력',{unchanged:'용도 변경 없음',dealer:'매매업자 판매 상품차',changed:'영업·비영업 변경',other:'기타'}],
      ['priorUse','매매업자 취득 전 용도',use], ['annualUses','제작연도부터 취득연도까지 용도','text','비영업용,영업용,영업용'],
      ['vatWon','증빙 부가세액 (원)','won'], ['vatConfirmed','부가세 증빙 확인','checkbox'],
      ['standardWon','기관 확인 시가표준액 (원)','won'], ['standardConfirmed','등록기관 금액 확인','checkbox']
    ],'시가표준액은 고시 기준가격과 잔가율로 계산합니다. 자동 조회가 어려우면 등록기관에서 확인한 금액을 입력하세요. 부가세는 증빙 확인 시에만 제외합니다.'],
    ['공채 매입 및 즉시매도 조건', [
      ['sizeClass','차량 규모',{medium:'중형',large:'대형'}], ['payloadTon','최대적재량 (t)','decimal'], ['specialCase','리스·렌트·특례 해당','checkbox'],
      ['bankSource','은행 / 확인 자료'], ['bankDate','은행 고시일','date'], ['resaleWon','실제 매도가 (원)','won'],
      ['discountPercent','할인율 (%)','decimal'], ['feeWon','은행 수수료 (원)','won'], ['bankVerified','당일 은행 조건 확인','checkbox']
    ],'여기에서 계산한 실제 은행 비용은 비교용입니다. 견적서에 반영하려면 공채 매입액을 직접 수정하세요.'],
    ['전기차 감면 대조', [
      ['registrationCompared','차명·차대번호·형식을 등록증 원본과 대조함','checkbox'],
      ['efficiency','인증 효율'], ['voltage','전압 (V)'], ['capacity','배터리 용량 (Ah)'], ['rangeKm','1회 충전 주행거리 (km)'],
      ['drive','구동 방식'], ['tires','앞 타이어 규격'], ['fuelCellKw','연료전지 최고출력 (kW)']
    ],'전기차 목록은 고객 취득일, 공채는 이전등록일로 대조합니다. 제원과 적용 기간 및 감면 기준이 모두 확정된 경우에만 차감합니다.']
  ];
  const lookupFields = new Set(['acquiredOn','category','use','origin','make','name','format','model','fuel','manufactureYearMonth','manufactureYear','modelYear','history','priorUse','annualUses','legalException']);
  const costKeys = ['stamp','insurance','platefee','sellingfee','fee'];
  let session = null;

  function prefill(car, identity, saleWon) {
    const r = car.registrationEvidence || {};
    return {
      saleWon, make:identity.make || r.make || car.make, name:identity.name || r.name || identity.model || car.model,
      format:identity.registrationFormat ?? (car.registrationFormat || r.format),
      manufactureYearMonth:identity.manufactureYearMonth ?? (car.manufactureYearMonth || r.manufactureYearMonth),
      manufactureYear:r.manufactureYear, modelYear:car.registrationDates?.modelYear || r.modelYear || String(identity.year || car.year || '').slice(0,4),
      category:r.category, use:r.use, origin:r.origin, fuel:r.fuel,
      cc:r.displacementCc, seats:r.seatingCapacity, sizeClass:r.sizeClass,
      payloadTon:Number.isSafeInteger(r.maxPayloadKg) ? r.maxPayloadKg / 1000 : '',
      technology:r.technology, fuelCellKw:r.fuelCellKw, efficiency:r.efficiency, voltage:r.voltage, capacity:r.capacity,
      rangeKm:r.rangeKm, drive:r.drive, tires:r.tires
    };
  }

  const format = amount => Number.isSafeInteger(amount) && amount >= 0 ? amount.toLocaleString('ko-KR') : '';
  function number(value, decimal = false) {
    const text = value.trim().replaceAll(',', '');
    if (!(decimal ? /^\d{1,3}(?:\.\d+)?$/ : /^\d{1,13}$/).test(text)) return null;
    return Number(text);
  }
  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function buildDetails(s, initial) {
    const summary = element('summary','이전비 설정');
    const panel = element('div',null,'snote-transfer-panel');
    panel.append(element('p','견적에는 차량가 기준 7%와 기존 공채 계산식을 적용합니다. 시가표준액과 은행 조건은 비교용입니다.'));
    for (const [title, fields, note] of sections) {
      const group = element('fieldset'), grid = element('div',null,'snote-transfer-grid');
      group.append(element('legend',title),grid);
      for (const [key, caption, kind = 'text', placeholder] of fields) {
        if (key === 'registrationCompared' && !s.assisted) continue;
        const choices = typeof kind === 'object';
        const label = element('label'), control = element(choices ? 'select' : 'input');
        control.id = 'quote-transfer-' + key;
        control.autocomplete = 'off';
        if (choices) {
          for (const [value, name] of Object.entries({'':'선택', ...kind})) {
            const option = element('option', name);
            option.value = value;
            control.append(option);
          }
        } else {
          control.type = ['date','month','checkbox'].includes(kind) ? kind : 'text';
          if (['won','integer','decimal'].includes(kind)) control.inputMode = kind === 'decimal' ? 'decimal' : 'numeric';
          control.maxLength = kind === 'won' ? 17 : 160;
          if (placeholder) control.placeholder = placeholder;
        }
        if (kind === 'checkbox') label.append(control,caption);
        else {
          control.value = kind === 'won' ? format(initial[key]) : initial[key] ?? '';
          label.append(caption,control);
        }
        s.controls[key] = control;
        control.addEventListener('input', event => { if (!event.isComposing) changed(s,key); });
        control.addEventListener('compositionend', () => changed(s,key));
        if (kind === 'won') control.addEventListener('blur', () => {
          const won = number(control.value);
          if (won != null) control.value = format(won);
        });
        grid.append(label);
      }
      if (note) group.append(element('p',note));
      panel.append(group);
    }
    const result = element('div', null, 'snote-transfer-result');
    result.setAttribute('role','status');
    for (const key of ['tax','bond','eco']) {
      s.notes[key] = element('p');
      result.append(s.notes[key]);
    }
    // Keep the regional principal available for comparison outside the paper.
    const comparison = element('table'), row = comparison.insertRow();
    row.insertCell().textContent = '비교용 공채 원금';
    row.insertCell();
    const face = element('input');
    face.id = 'quote-bond-face';
    face.inputMode = 'numeric';
    face.setAttribute('aria-label','비교용 공채 원금');
    row.insertCell().append(face);
    panel.append(comparison);
    panel.prepend(result);
    const done = element('button','견적서 보기');
    done.type = 'button';
    done.addEventListener('click', () => { s.details.open = false; summary.focus(); });
    const save = element('button','계산 근거 저장');
    save.id = 'quote-transfer-save-basis';
    save.type = 'button';
    save.addEventListener('click', () => document.defaultView.snoteDownloadQuoteBasis?.());
    panel.append(done,save);
    s.details.replaceChildren(summary,panel);
  }

  function buildAmounts(s) {
    for (const [key,id] of Object.entries(amounts)) {
      const input = get(id), guide = input.closest('tr').cells[1];
      const label = element('span'), reset = element('button','예상액 복원','snote-quote-estimate-reset');
      reset.type = 'button';
      reset.setAttribute('aria-label',input.getAttribute('aria-label') + ' 예상액 복원');
      const empty = element('span','—','snote-quote-unknown');
      input.placeholder = '—';
      input.after(empty);
      guide.replaceChildren(label);
      if (key === 'taxWon') {
        s.status = element('span',null,'snote-quote-ev-status');
        s.status.id = 'quote-ev-status';
        guide.append(s.status);
      }
      guide.append(reset);
      s.rows[key] = {input,guide,label,empty,reset};
      function override(value) {
        if (value === undefined) delete s.manual[key];
        else s.manual[key] = value;
        if (key === 'faceWon') s.controls.bankVerified.checked = false;
        render(s);
      }
      input.addEventListener('input', () => override(number(input.value)), {signal:s.abort.signal});
      // Keep the focused numeric field in place until the click. Blurring it
      // on mouse-down can move a scaled mobile sheet away from the pointer.
      reset.addEventListener('mousedown', event => {
        if (event.button === 0 && document.activeElement === input) event.preventDefault();
      });
      reset.addEventListener('click', () => { override(undefined); input.focus(); });
    }
  }

  function read(s) {
    const input = {...s.trim};
    for (const [key,control] of Object.entries(s.controls)) {
      if (control.type === 'checkbox') input[key] = control.checked;
      else if (control.inputMode === 'numeric' || control.inputMode === 'decimal') {
        input[key] = number(control.value, control.inputMode === 'decimal');
        control.setAttribute('aria-invalid',String(!!control.value && input[key] == null));
      } else input[key] = control.value.trim();
    }
    if (input.history !== 'dealer') input.priorUse = '';
    input.annualUses = input.history === 'changed'
      ? input.annualUses.split(',').map(item => ({'비영업용':'private','영업용':'business'})[item.trim()] || '') : [];
    return input;
  }

  function estimate(s, input) {
    const hold = {status:unknown, reason:'적용 기준을 확인해 주세요.'};
    const assessment = s.engine?.calculateQuoteTransfer(input,s.lookup) || hold;
    const ordinary = input.technology === 'ordinary';
    // Being in the environmental registry alone does not establish eligibility
    // for a battery-electric vehicle benefit. Bond eligibility has its own date.
    // Do not let a non-empty malformed displacement turn into a blank
    // (the normal value for a BEV) when parsing numeric controls.
    const invalidCc = input.cc == null && s.controls.cc.value.trim() !== '';
    const lookupEco = date => invalidCc ? hold :
      s.registry?.matchEco({...input,model:input.name,transferDate:date}) || hold;
    const transferEco = ordinary ? {status:'일반'} : lookupEco(input.transferDate);
    const electric = ['BEV','BEV_BUS'].includes(input.technology);
    let eco;
    if (ordinary || ['HEV','PHEV'].includes(input.technology)) {
      eco = {status:'불가능',reason:'순수 전기차 대상이 아닙니다.'};
    } else if (!electric) {
      eco = {status:unknown,reason:input.technology ? '수소차 감면 기준을 별도로 확인하세요.' : '동력 구분을 확인하세요.'};
    } else if (input.manufactureYear == null && s.controls.manufactureYear.value.trim() !== '') {
      eco = {status:unknown,reason:'제작연도를 확인하세요.'};
    } else if (!input.acquiredOn) {
      eco = {status:unknown,reason:'고객 취득일을 확인하세요.'};
    } else {
      eco = input.acquiredOn === input.transferDate ? transferEco : lookupEco(input.acquiredOn);
    }
    // Original workbook, rounded once per displayed line so every total
    // equals the sum of the printed amounts. No lookup is needed to quote.
    const sale = input.saleWon;
    const grossWon = sale == null ? null : Math.round(sale * 7 / 100);
    const relief = s.engine?.quoteRelief?.(input,eco,grossWon,s.manualEV,s.registry?.versions?.eco,s.renewal);
    const discountWon = relief?.discountWon ?? 0;
    if (relief) eco = relief.eco;
    const tax = {baseWon:sale,baseSource:'sale',ratePercent:7,grossWon,discountWon,
      taxWon:grossWon == null ? null : grossWon-discountWon,reason:'차량가 × 7%',versions:assessment.versions};
    // (sale + 700000) / 1.1 * 12% * 10% = (sale + 700000) * 3 / 275
    const cost = {costWon:sale ? Math.round((sale+700000)*3/275) : sale,
      reason:'(차량가 + 70만 원) ÷ 1.1 × 12% × 10%'};
    const bank = {source:input.bankSource, verified:input.bankVerified, date:input.bankDate,
      feeWon:input.feeWon, resaleWon:input.resaleWon, discountPercent:input.discountPercent};
    const bond = s.registry?.calculateBond({
      region:input.region, transferDate:input.transferDate, vehicleClass:input.category, usage:input.use,
      cc:input.cc, seats:input.seats, ecoStatus:transferEco.status, technology:input.technology,
      payloadTon:input.payloadTon, sizeClass:input.sizeClass, specialCase:input.specialCase,
      baseWon:assessment.baseWon, salePriceWon:input.saleWon, bank
    }) || hold;
    const bankCost = Object.hasOwn(s.manual,'faceWon')
      ? s.rules?.calculateBankCost(s.manual.faceWon,bank,input.transferDate) || hold : bond;
    return {tax,eco,bond,cost,comparison:{assessment,bankCost}};
  }

  function render(s) {
    if (s !== session) return;
    const basis = read(s);
    const {tax,eco,bond,cost,comparison} = estimate(s,basis);
    const estimated = {taxWon:tax.taxWon ?? null, faceWon:bond.faceWon ?? null, bondWon:cost.costWon ?? null};
    const values = {...estimated, ...s.manual};
    // A late official valuation can change the face value even after a bank
    // confirmation. Do not apply proceeds quoted for a different principal.
    if (basis.bankVerified && s.snapshot?.faceWon !== values.faceWon) {
      s.controls.bankVerified.checked = false;
      return render(s);
    }
    const guides = {
      taxWon:tax.reason + (tax.discountWon ? ' − ' + format(tax.discountWon) + '원' : ''),
      faceWon:'참고용',
      bondWon:cost.reason
    };
    for (const key of Object.keys(amounts)) {
      const {input,label,empty,reset} = s.rows[key], manual = Object.hasOwn(s.manual,key);
      if (manual) guides[key] = '직접 입력';
      label.textContent = guides[key];
      reset.hidden = !manual;
      empty.hidden = values[key] != null;
      const text = format(values[key]);
      if (input.value !== text) input.value = text;
    }
    s.status.textContent = tax.discountWon && !Object.hasOwn(s.manual,'taxWon') ? '전기차 감면 확정' : '';
    s.status.hidden = !s.status.textContent;
    s.status.dataset.status = eco.status;
    s.controls.priorUse.parentElement.hidden = basis.history !== 'dealer';
    s.controls.annualUses.parentElement.hidden = basis.history !== 'changed';
    const tech = basis.technology;
    if (s.assisted) s.controls.registrationCompared.parentElement.hidden = tech !== 'BEV';
    s.controls.efficiency.closest('fieldset').hidden = !tech || tech === 'ordinary';
    for (const key of ['voltage','capacity']) s.controls[key].parentElement.hidden = !tech.startsWith('BEV');
    for (const key of ['drive','tires']) s.controls[key].parentElement.hidden = tech.includes('BUS');
    s.controls.rangeKm.parentElement.hidden = tech !== 'BEV';
    s.controls.fuelCellKw.parentElement.hidden = !tech.startsWith('FCEV');
    s.controls.efficiency.placeholder = tech === 'PHEV' ? '복합/CS/CD' : tech === 'HEV' ? 'km/L' : tech.startsWith('FCEV') ? 'km/kg' : 'km/kWh';
    const money = value => value == null ? '—' : format(value) + '원';
    s.notes.tax.textContent = '취득세 ' + money(values.taxWon) + ' · ' + guides.taxWon +
      (comparison.assessment.ok ? ' · 등록 기준 참고액 ' + money(comparison.assessment.taxWon) : '');
    s.notes.bond.textContent = '공채 매입액 ' + money(values.bondWon) + ' · ' + guides.bondWon +
      (comparison.bankCost.costWon != null ? ' · 은행 비용 참고액 ' + money(comparison.bankCost.costWon) : '');
    s.notes.eco.textContent = eco.dateConflict || eco.pendingComparison ? eco.reason :
      eco.status === unknown ? '' : '전기차 감면 ' + eco.status + ' · ' + eco.reason;
    s.snapshot = {
      ...values, comparison, saleWon:basis.saleWon, evStatus:eco.status, guides, basis, estimated, manual:{...s.manual},
      versions:{...tax.versions,...s.registry?.versions}, valuation:s.lookup?.valuation ?? null,
      priceRow:s.lookup?.ok ? {sheet:s.lookup.row?.sheet,row:s.lookup.row?.row} : null, tax, bond, cost, eco
    };
    s.onChange?.();
  }

  async function lookup(s) {
    if (session !== s || !s.engine) return;
    const revision = s.revision;
    let result;
    try { result = await s.engine.lookupQuoteStandard(read(s)); }
    catch { result = {ok:false,reason:'시가표준액 조회에 실패했습니다.'}; }
    if (session !== s || s.revision !== revision) return;
    s.lookup = result;
    render(s);
  }

  function changed(s,key) {
    if (s.assisted && ['make','name','format','model','technology'].includes(key)) {
      s.controls.registrationCompared.checked = false;
    }
    if (key === 'vatWon' || key === 'saleWon') s.controls.vatConfirmed.checked = false;
    if (key === 'standardWon' || lookupFields.has(key)) s.controls.standardConfirmed.checked = false;
    if (key !== 'bankVerified') s.controls.bankVerified.checked = false;
    if (lookupFields.has(key)) {
      s.lookup = null;
      s.revision++;
      clearTimeout(s.timer);
      if (s.engine) s.timer = setTimeout(() => lookup(s),300);
    }
    render(s);
  }

  function isEvReliefLabel(value) {
    // Ignore brackets and an amount written into the name, such as
    // '전기차 감면 90만원' or '전기차 감면(취득세)'.
    const key = String(value || '').normalize('NFKC').replace(/[\s()[\]·:]+/gu,'')
      .replace(/[-−]?\d[\d,.]*(?:만|천)?원?$/u,'');
    return /^(?:전기(?:자동|승용)?차|EV)(?:취득세|세금|세액)?감면(?:액|금액|분|세액|취득세)?$/iu.test(key);
  }
  function manualEV() {
    return costKeys.some(key =>
      isEvReliefLabel(get('quote-'+key+'-label')?.value));
  }
  // Editing aid only. The printed 7% line and every total stay as they are.
  // Both sides carry the same EV relief, so only the rate and base differ.
  function taxGap() {
    const q = session?.snapshot, registered = q?.comparison?.assessment;
    if (!registered?.ok || !Number.isSafeInteger(q.tax.grossWon) || Object.hasOwn(q.manual,'taxWon')) return null;
    let reliefWon = q.tax.discountWon ? session.engine.evQuoteCapWon(q.basis.acquiredOn) : 0;
    if (session.manualEV) {
      reliefWon = 0;
      for (const key of costKeys) {
        if (!isEvReliefLabel(get('quote-'+key+'-label')?.value)) continue;
        const digits = String(get('quote-'+key)?.value || '').replace(/\D/g,'');
        if (!digits) return null; // The missing amount has its own notice.
        reliefWon += Number(digits);
      }
    }
    const after = won => Math.max(0,won-reliefWon);
    const quoteWon = after(q.tax.grossWon), registeredWon = after(registered.taxWon);
    const differenceWon = registeredWon-quoteWon;
    // The quote rounds to 1 won and the tax drops amounts under 10 won. Skip
    // that step alone, by applying the tax rounding to the quote's own 7%.
    const rounded = Number(BigInt(q.saleWon)*BigInt(q.tax.ratePercent)/1000n*10n);
    if (!differenceWon || after(rounded) === registeredWon) return null;
    const causes = [];
    if (registered.ratePercent !== q.tax.ratePercent)
      causes.push((use[q.basis.use] || '')+' '+(categories[q.basis.category] || '')+' 세율 '+registered.ratePercent+'%');
    if (registered.baseSource === 'standard') causes.push('매매가보다 높은 시가표준액 '+format(registered.baseWon)+'원');
    else if (registered.vatWon) causes.push('증빙 부가세 '+format(registered.vatWon)+'원 제외');
    return Object.freeze({quoteWon,registeredWon,differenceWon,reliefWon,causes:Object.freeze(causes),
      light:String(q.basis.category).startsWith('light')});
  }
  function syncDeduction() {
    if (!session || session.manualEV === manualEV()) return;
    session.manualEV = manualEV();
    render(session);
  }
  function reset() {
    const s = session;
    if (!s) return;
    session = null;
    clearTimeout(s.timer);
    s.abort.abort();
    s.details.open = false;
    s.details.replaceChildren();
    for (const {input,empty,guide} of Object.values(s.rows)) {
      input.value = '';
      empty.remove();
      guide.replaceChildren();
    }
  }
  async function start({car = {}, identity = {}, saleWon, onChange}) {
    reset();
    const s = session = {
      // Shared contract projections omit registration evidence. Require the
      // original instead of reading private source data. A local comparison
      // in the open detail form also matters before the vehicle is saved.
      assisted:/^sc:/i.test(car.id || '') || !!car.registrationEvidence?.assisted ||
        document.defaultView.SnoteRegistrationDetail?.needsComparison?.(car) === true,
      details:get('quote-transfer-details'), controls:{}, rows:{}, notes:{}, manual:{},
      trim:{grade:identity.grade ?? car.grade, subgrade:identity.subgrade ?? car.subgrade, generation:identity.generation ?? car.generation},
      abort:new document.defaultView.AbortController(), revision:0, manualEV:manualEV(), onChange
    };
    buildDetails(s,prefill(car,identity,saleWon));
    buildAmounts(s);
    render(s);
    await Promise.all([
      loadTax().catch(() => null).then(engine => {
        if (session !== s) return;
        s.engine = engine;
        const pending = engine?.loadQuoteRenewal?.(s.abort.signal);
        const initial = lookup(s);
        if (!pending) return initial;
        return Promise.all([initial,pending.then(receipt => {
          if (session !== s || !receipt) return;
          s.renewal = receipt;
          render(s);
        })]);
      }),
      loadRules().then(async rules => {
        const registry = await rules.loadQuoteRegistry();
        if (session !== s) return;
        s.rules = rules;
        s.registry = registry;
        const regions = element('datalist');
        regions.id = 'quote-transfer-regions';
        for (const name of registry.regions) {
          const option = element('option');
          option.value = name;
          regions.append(option);
        }
        s.controls.region.after(regions);
        s.controls.region.setAttribute('list',regions.id);
      }).catch(() => null).then(() => render(s))
    ]);
    return session === s ? s.snapshot : null;
  }
  function setSale(won) {
    if (!session || session.snapshot.saleWon === won) return;
    session.controls.saleWon.value = format(won);
    changed(session,'saleWon');
  }
  return Object.freeze({start,setSale,reset,isEvReliefLabel,taxGap,syncDeduction,snapshot:() => session?.snapshot ?? null});
});
