// The only posted cost is costs.acquisitionTax. Keep the purchase assumptions
// outside costs so neither the legacy money codec nor totals count them twice.
(function () {
  'use strict';
  const tax = window.SnoteInventoryAcquisitionTax;
  let session;
  const by = id => document.getElementById(id);
  const won = n => n.toLocaleString('ko-KR') + '원';
  const reliefLabel = {
    none:'감면 없음', minimum:'소액 부징수', stockExempt:'상품용 전액 면제', stock85:'상품용 85% 감면',
    electric:'전기차 감면', lightPassenger:'경승용 감면', lightCommercial:'경형 감면'
  };
  function setText(el, value) { if (el.textContent !== value) el.textContent = value; }
  // A calculator exists only for the active unsaved registration. Moving the
  // original input keeps the existing money formatter and cost pipeline intact.
  function startNew(purchase) {
    if (session) {
      const {events, panel, wrapper, badge, summary} = session;
      events.abort();
      panel.before(wrapper);
      panel.remove();
      badge.remove();
      summary.remove();
      session = null;
    }
    if (!purchase || !['admin','dealer'].includes(currentUser?.role)) return;
    const field = by('new-acquisitionTax'), grid = field?.closest('.cost-fieldgrid');
    if (!grid) return;
    const wrapper = field.closest('.formitem');
    wrapper.hidden = false;
    field.value = field.dataset.lastValidMoney = '';
    const badge = document.createElement('span');
    badge.id = 'new-tax-badge';
    badge.className = 'purchase-tax-badge';
    wrapper.querySelector('label').after(badge);
    const summary = document.createElement('p');
    summary.id = 'new-tax-summary';
    by('add-cost-summary').before(summary);
    const panel = document.createElement('section');
    panel.className = 'purchase-tax';
    panel.id = 'new-tax';
    panel.setAttribute('aria-label','예상 매입취득세');
    const id = name => 'new-tax-'+name;
    const get = name => by(id(name));
    panel.innerHTML = `
      <div class="purchase-tax-head">
        <button type="button" id="${id('confirm')}" disabled>고지액 확정</button>
        <button type="button" id="${id('restore')}" hidden>자동계산 다시 적용</button>
      </div>
      <small id="new-tax-guide">예상 계산액이며 실제 납부액과 다를 수 있습니다. 등록 전 수정 가능합니다.</small>
      <div class="purchase-tax-row">
        <label>등록증상 차종<select id="${id('category')}"><option value="">차종 선택</option></select></label>
        <label>용도<select id="${id('use')}"><option value="">용도 선택</option><option value="private">비영업용</option><option value="business">영업용</option></select></label>
      </div>
      <label class="purchase-tax-check"><input type="checkbox" id="${id('stock')}">상품용 감면 요건 충족 (등록 매매업자의 매매용 중고차)</label>
      <details>
        <summary>시가표준액 · 부가세 · 기타 감면</summary>
        <div class="purchase-tax-row">
          <label>취득가격 기준<select id="${id('basis')}"><option value="price">차대금 전액</option><option value="supply">세금계산서 공급가액</option><option value="custom">직접 입력</option></select></label>
          <label hidden><span id="${id('caption')}"></span><input id="${id('base')}" type="text" inputmode="numeric" class="detail-money-input" autocomplete="off" placeholder="원 단위"></label>
        </div>
        <label hidden>증빙상 부가세 (원)<input id="${id('vat-amount')}" class="detail-money-input" inputmode="numeric" type="text" autocomplete="off"></label>
        <label class="purchase-tax-check" hidden><input type="checkbox" id="${id('vat')}">부가세 포함 차대금으로, 증빙에서 공급가액과 부가세를 확인했습니다.</label>
        <div class="purchase-tax-row">
          <label>시가표준액 (원)<input id="${id('standard')}" type="text" inputmode="numeric" class="detail-money-input" autocomplete="off" placeholder="확인 시 입력"></label>
          <label>증빙을 확인한 법정 예외<select id="${id('exception')}"><option value="">해당 없음</option></select></label>
        </div>
        <label class="purchase-tax-check"><input type="checkbox" id="${id('missing')}">신고가액 없음</label>
        <small>신고가액이 없거나 시가표준액보다 낮으면 시가표준액을 적용합니다. 법인장부만으로는 예외가 인정되지 않습니다.</small>
        <label class="purchase-tax-check"><input type="checkbox" id="${id('electric')}">취득일의 고시 대상과 전기차 감면 요건을 확인했습니다</label>
        <label class="purchase-tax-check" hidden><input type="checkbox" id="${id('light')}">경형자동차 별도 감면 요건 충족</label>
        <small>매입일 기준으로 적용 가능한 감면 중 가장 유리한 한 가지만 적용합니다.</small>
      </details>
      <div class="purchase-tax-result" id="${id('result')}" role="status"></div>
      <small id="${id('hint')}"></small>`;
    grid.prepend(panel);
    panel.querySelector('.purchase-tax-head').prepend(wrapper);
    for (const [key,label] of Object.entries(tax.categories)) get('category').add(new Option(label,key));
    get('category').add(new Option('이륜 (세율 별도 확인)','motorcycle'));
    for (const [key,label] of Object.entries(tax.exceptions)) get('exception').add(new Option(label,key));
    const price = by('new-buy'), date = by('new-purchase-date');
    const events = new AbortController(), {signal} = events;
    const s = session = {actor:currentUser, price, date, panel, wrapper, badge, summary, field, get, events,
      mode:'auto', lastPrice:readDetailMoney(price.value)};
    s.valuation=window.SnotePurchaseValuation.mount(s);
    field.addEventListener('input', () => { s.mode = 'manual'; }, {capture:true,signal});
    get('confirm').addEventListener('click', () => {
      if (!field.value.trim() || !tax.validWon(readDetailMoney(field.value))) return;
      s.mode = 'confirmed';
      updateAddSummary();
    }, {signal});
    get('restore').addEventListener('click', () => {
      s.mode = 'auto';
      updateAddSummary();
    }, {signal});
    for (const key of ['base','vat-amount']) get(key).addEventListener('input', () => { get('vat').checked = false; }, {signal});
    get('basis').addEventListener('input', () => { get('base').value = get('vat-amount').value = ''; get('vat').checked = false; }, {signal});
  }
  function active() {
    return session && session.actor === currentUser && ['admin','dealer'].includes(currentUser?.role)
      && session.panel.isConnected && by('overlay').classList.contains('open')
      && window.SnotePurchaseRegistration?.mode() === 'purchase';
  }
  function sync() {
    if (!active() || window.SnotePurchaseRegistration.isSaving() || window.SnotePurchaseRegistration.isPending()) return;
    const s = session, {get, price, date, field, badge, mode} = s;
    const basis = get('basis').value, category = get('category').value, use = get('use').value;
    const priceWon = readDetailMoney(price.value);
    if (priceWon !== s.lastPrice) {
      get('vat').checked = false;
      s.lastPrice = priceWon;
    }
    const light = tax.isLight(category) && !(category === 'lightPassenger' && use === 'business');
    if (!light) get('light').checked = false;
    get('light').parentElement.hidden = !light;
    // Switching years invalidates the previous year's standard and exception.
    const acquiredOn = date.value;
    const valuation = s.valuation.sync(tax.date(acquiredOn) ? acquiredOn : '',category,use);
    const noDeclaration = get('missing').checked, exception = get('exception').value;
    const standardOnly = noDeclaration && !exception;
    get('basis').parentElement.parentElement.hidden = standardOnly;
    get('base').parentElement.hidden = basis === 'price';
    get('vat-amount').parentElement.hidden = get('vat').parentElement.hidden = standardOnly || basis !== 'supply';
    setText(get('caption'), basis === 'supply' ? '공급가액 (원)' : '과세표준 (원)');
    get('restore').hidden = mode === 'auto';
    get('confirm').hidden = mode === 'confirmed';
    const input = {priceWon, noDeclaration, exception,
      standardWon:get('standard').value ? readDetailMoney(get('standard').value) : null,
      vatWon:basis === 'supply' ? readDetailMoney(get('vat-amount').value) : null, acquiredOn, category, use, stock:get('stock').checked,
      basis, basisWon:basis === 'price' ? null : readDetailMoney(get('base').value),
      vatConfirmed:basis === 'supply' && get('vat').checked, electric:get('electric').checked, lightRelief:light && get('light').checked};
    const result = get('result'), hint = get('hint');

    const likely=mode==='auto'&&valuation?.selection?.matched==='likely'&&valuation.standardSource==='db'&&!exception;
    // A tentative EV row is a comparison only. Never carry its standard or
    // relief into the estimate while vehicle identification is unresolved.
    const fuel=(valuation?.query?.fuel || '').normalize('NFKC').replace(/\s/g,'');
    const evFuel=/^(전기|전기차|전기자동차|전기\(배터리\)|순수전기|BEV|EV|ELECTRIC|BATTERYELECTRIC)$/i.test(fuel);
    const printed=valuation?.identity;
    const evConflict=mode==='auto' && input.electric && (
      (fuel && !evFuel) || printed?.displacementCc>0 ||
      (printed?.manufactureYearMonth && printed.manufactureYearMonth>acquiredOn.slice(0,7)) ||
      (printed?.manufactureYear && printed.manufactureYear>acquiredOn.slice(0,4)));
    const evOutOfRange=mode==='auto' && input.electric && acquiredOn>tax.rules.electricVerifiedThrough;
    if(evConflict || evOutOfRange) input.electric=false;
    const evReview=mode==='auto' && (evFuel || get('electric').checked) && (likely ||
      (valuation?.requiresReview && !valuation.standardSource && !valuation.calculation));
    if (evReview) {
      input.electric=false;
      if (likely) input.standardWon=null;
    }
    // A registration photo can provide the legal category and use even
    // when a standard cannot be established. Estimate at the stated price
    // only, without any relief or a guess about the previous vehicle use.
    const documentEstimate=mode==='auto' && valuation?.requiresReview && !valuation.standardSource &&
      !valuation.calculation && (!valuation.selection || valuation.needsHistory) && !noDeclaration && !exception &&
      basis==='price' && priceWon>0 && !input.stock && !input.lightRelief && !input.electric &&
      !!window.SnotePurchaseDocument?.facts?.();
    const priceEstimate=(evReview && !standardOnly && !exception) || documentEstimate;
    let quote;
    s.error = null;
    try {
      if (mode==='auto' && !tax.date(acquiredOn)) throw Error('매입 날짜를 확인해 주세요.');
      if(mode==='auto'&&valuation?.requiresReview&&!valuation.standardSource&&!exception&&!priceEstimate)
        throw Error('차량 형식 및 시가표준액 대조를 완료하거나 확인된 세액을 직접 입력하세요.');
      if (mode==='auto' && valuation?.calculation && !valuation.standardSource && !exception)
        throw Error('확인한 시가표준액을 입력하거나 DB 금액을 다시 적용하세요.');
      if (!price.value.trim() && !standardOnly && basis === 'price') throw Error('매입가를 입력해 주세요.');
      if(mode==='auto' && category==='motorcycle')throw Error('이륜차의 세율과 고지세액을 확인해 직접 입력하세요.');
      if(mode==='auto')quote=tax.calculate(input);
      result.classList.remove('is-error');
      setText(result,quote ? `적용 과세표준 ${won(quote.baseWon)}${quote.standardApplied?' (시가표준액)':''} × ${quote.rate}% · ${reliefLabel[quote.relief]}` : '자동계산 다시 적용 전까지 입력한 금액을 유지합니다.');
    } catch (error) {
      result.classList.add('is-error');
      setText(result,'확인 필요 · '+error.message);
      // With no tax details supplied, a registration may stay unassessed.
      // A partial or inconsistent declaration requires review or a manual amount.
      if (mode === 'auto' && (category || use || input.stock || basis !== 'price' || input.standardWon != null
          || noDeclaration || exception || input.electric)) {
        error.field = !tax.date(acquiredOn) ? date : !category ? get('category') : !use ? get('use') : error.message.includes('시가표준액')
          ? get('standard') : basis === 'price' ? field : get('base');
        s.error = error;
      }
    }
    if (mode === 'auto') field.value = field.dataset.lastValidMoney = quote ? quote.amountWon.toLocaleString('ko-KR') : '';
    const label = mode === 'auto' ? (quote ? (priceEstimate?(evReview?'자동계산 · 전기차 감면 미적용':'자동계산 · 매입가 기준 잠정액'):likely?'자동계산 · 유력':'자동계산') : '확인 필요') : mode === 'confirmed' ? '고지액 확정' : '직접입력';
    setText(badge, label);
    badge.classList.toggle('is-auto', mode === 'auto' && !!quote);
    get('confirm').disabled = !field.value.trim();
    const notes = [tax.date(acquiredOn) ? acquiredOn + ' 기준' : '매입 날짜 확인 필요'];
    if (evReview) notes.push((likely?'유력':'확인 필요')+' · 전기차 감면과 미확정 시가표준액은 적용하지 않았습니다.');
    else if (likely) notes.push('유력 후보로 계산했습니다. 등록증과 고시표를 확인하세요.');
    if (!input.standardWon && !exception && !noDeclaration) notes.push('잠정·과표 확인 필요 · 시가표준액에 따라 납부액이 늘 수 있습니다.');
    if (!input.stock && mode==='auto') notes.push('상품용 감면 미적용');
    if (exception) notes.push('법정 예외 적용');
    if (basis === 'supply' && !input.vatConfirmed && !standardOnly) notes.push('부가세 미확인으로 차대금 전액 적용');
    if (input.stock && input.acquiredOn > tax.rules.inventoryUntil) notes.push('상품용 감면 기간 종료');
    if (evConflict) notes.push('연료·배기량·제작일과 일치하지 않아 전기차 감면을 적용하지 않았습니다.');
    else if (evOutOfRange) notes.push('취득일이 고시 검증 범위를 벗어나 전기차 감면을 적용하지 않았습니다.');
    if (input.lightRelief && input.acquiredOn > tax.rules.lightUntil) notes.push('경형 감면 기간 종료');
    if (!field.value && !s.error) notes.push('금액을 입력하지 않으면 미확인으로 남습니다.');
    setText(hint,notes.join(' · '));
    // Version 2 records how the estimate was obtained. Never reactivate a
    // version 1 calculator in a legacy client when opening this vehicle.
    const provisional=!!quote && !exception && (likely||valuation?.standardSource==='initialPrice'||!input.standardWon ||
      (valuation?.standardSource==='db' && !!valuation.calculation?.warning));
    setText(s.summary, '예상 매입취득세 · '+(field.value ? field.value+'원 ('+label+')' : '확인 필요 · 미입력')+
      (provisional?' · 잠정·과표 확인 필요':''));
    s.snapshot = field.value ? {version:2, mode, ...input, purchaseDate:date.value, ruleId:quote?.ruleId || null,
      ...(valuation?{valuation}:{}),provisional,...(quote?{appliedBaseWon:quote.baseWon,rate:quote.rate,relief:quote.relief}:{})} : null;
  }
  // Validation and submit must never run the calculator or replace the field.
  function read() {
    if (!active()) throw Error('매입취득세 입력 화면을 다시 열어 주세요.');
    if(session.mode==='auto' && session.valuation.waiting())throw Error('공식 기준가격 조회가 끝나면 예상액을 확인해 주세요.');
    if (session.error) {
      const details = session.error.field.closest('details');
      if (details) details.open = true;
      throw session.error;
    }
    return session.snapshot;
  }
  window.SnotePurchaseTax = Object.freeze({sync, startNew, read, dates:()=>active()?session.valuation.dates():null, prefill:fields=>{if(active())session.valuation.fill(fields);}});
})();
