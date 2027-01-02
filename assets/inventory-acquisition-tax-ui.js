// The only posted cost is costs.acquisitionTax. Keep the purchase assumptions
// outside costs so neither the legacy money codec nor totals count them twice.
(function () {
  'use strict';
  const tax = window.SnoteInventoryAcquisitionTax;
  let session;
  const by = id => document.getElementById(id);
  const won = n => n.toLocaleString('ko-KR') + '원';
  const reliefLabel = {none:'감면 없음', minimum:'소액 부징수', stockExempt:'상품용 전액 면제', stock85:'상품용 85% 감면'};
  const defaults = {category:'passenger', use:'private'};
  function setText(el, value) { if (el.textContent !== value) el.textContent = value; }
  // A calculator exists only for the active unsaved registration. Moving the
  // original input keeps the existing money formatter and cost pipeline intact.
  function startNew(purchase) {
    if (session) {
      const {events, panel, wrapper, badge, invoice, summary} = session;
      events.abort();
      panel.before(wrapper);
      panel.remove();
      invoice.remove();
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
    const invoice = document.createElement('span');
    invoice.className = 'purchase-tax-invoice';
    invoice.innerHTML = '<label class="purchase-tax-check"><input type="checkbox" id="new-tax-invoice">세금계산서 발행</label>';
    const badge = document.createElement('span');
    badge.id = 'new-tax-badge';
    badge.className = 'purchase-tax-badge';
    wrapper.querySelector('label').after(invoice, badge);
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
      <label class="purchase-tax-supply" hidden>실제 공급가액 (선택)<input id="${id('supply')}" type="text" inputmode="numeric" class="detail-money-input" autocomplete="off" aria-describedby="${id('supply-note')}"><small id="${id('supply-note')}">세금계산서의 공급가액을 알면 입력하세요. 비워 두면 매입가를 1.1로 나누어 계산합니다.</small></label>
      <div class="purchase-tax-row">
        <label>등록증상 차종<select id="${id('category')}"><option value="" hidden>차종 확인 필요</option></select></label>
        <label>용도<select id="${id('use')}"><option value="private">비영업용</option><option value="business">영업용</option></select></label>
      </div>
      <div class="purchase-tax-result" id="${id('result')}" role="status"></div>
      <small id="${id('hint')}"></small>
      <details id="${id('standard-box')}">
        <summary>시가표준액 대조 <span id="${id('standard-state')}"></span></summary>
        <label class="purchase-tax-standard">시가표준액 (원)<input id="${id('standard')}" type="text" inputmode="numeric" class="detail-money-input" autocomplete="off" placeholder="확인 시 입력"></label>
        <small>매입가 또는 공급가액이 시가표준액보다 낮으면 시가표준액으로 계산합니다.</small>
      </details>`;
    grid.prepend(panel);
    panel.querySelector('.purchase-tax-head').prepend(wrapper);
    for (const key of tax.purchaseCategories) get('category').add(new Option(tax.categories[key],key));
    for (const [key,value] of Object.entries(defaults)) get(key).value = value;
    const price = by('new-buy'), date = by('new-purchase-date');
    const events = new AbortController(), {signal} = events;
    const s = session = {actor:currentUser, price, date, panel, wrapper, badge, invoice, summary, field, get, events,
      mode:'auto', unsupported:'', printed:{category:'',use:''}};
    // The certificate sets a choice once. The same reading, sent again, never
    // undoes a later change by the user. Removing it restores the default.
    s.assign = (key, value) => {
      if (value === s.printed[key]) return;
      s.printed[key] = value;
      const known = !value || [...get(key).options].some(option => option.value === value);
      if (key === 'category') s.unsupported = known ? '' : tax.categories[value] || '이륜';
      get(key).value = known ? value || defaults[key] : '';
    };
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
    get('invoice').addEventListener('change', () => {
      get('supply').value = get('supply').dataset.lastValidMoney = '';
    }, {signal});
    get('category').addEventListener('change', () => { s.unsupported = ''; }, {signal});
  }
  function active() {
    return session && session.actor === currentUser && ['admin','dealer'].includes(currentUser?.role)
      && session.panel.isConnected && by('overlay').classList.contains('open')
      && window.SnotePurchaseRegistration?.mode() === 'purchase';
  }
  function sync() {
    if (!active() || window.SnotePurchaseRegistration.isSaving() || window.SnotePurchaseRegistration.isPending()) return;
    const s = session, {get, price, date, field, badge, mode} = s;
    const category = get('category').value, use = get('use').value, invoice = get('invoice').checked;
    const priceWon = readDetailMoney(price.value), acquiredOn = date.value, dated = tax.date(acquiredOn);
    // Switching years invalidates the previous year's standard value.
    const valuation = s.valuation.sync(dated ? acquiredOn : '',category,use);
    const entered = name => get(name).value.trim() ? readDetailMoney(get(name).value) : null;
    const supplyWon = invoice ? entered('supply') : null, standardWon = entered('standard');
    get('supply').closest('label').hidden = !invoice;
    const estimated = invoice && tax.validWon(priceWon) && priceWon ? '예상 '+won(tax.supplyOf(priceWon)) : '';
    if (get('supply').placeholder !== estimated) get('supply').placeholder = estimated;
    get('restore').hidden = mode === 'auto';
    get('confirm').hidden = mode === 'confirmed';
    const input = {priceWon, invoice, supplyWon, standardWon, category, use, acquiredOn};
    const result = get('result'), ready = dated && priceWon > 0 && !!category;
    const likely = valuation?.standardSource === 'db' && valuation.selection?.matched === 'likely';
    let quote, problem = '';
    s.error = null;
    if (mode === 'auto') try {
      if (!dated) problem = '매입 날짜를 확인해 주세요.';
      else if (!category) problem = (s.unsupported ? '등록증 차종 '+s.unsupported+'은 자동계산 대상이 아닙니다. ' : '')+'차종을 선택하거나 확인한 세액을 직접 입력하세요.';
      else if (ready) quote = tax.purchaseEstimate(input);
    } catch (error) {
      problem = error.message;
      // Only an amount the user typed here stops the registration.
      error.field = problem.includes('시가표준액') ? get('standard') : problem.includes('공급가액') ? get('supply') : null;
      if (error.field) s.error = error;
    }
    result.classList.toggle('is-error',!!problem);
    const basis = !quote ? '' : quote.standardApplied ? '시가표준액 '+won(quote.baseWon) : !invoice ? '차대금 '+won(quote.baseWon)
      : '공급가액 '+won(quote.baseWon)+(quote.supplySource === 'actual' ? ' (입력)' : ' (차대금 ÷ 1.1)');
    setText(result,problem ? '확인 필요 · '+problem : quote ? basis+' × '+quote.rate+'% · '+reliefLabel[quote.relief]
      : mode === 'auto' ? '매입가를 입력하면 자동으로 계산합니다.' : '자동계산 다시 적용 전까지 입력한 금액을 유지합니다.');
    if (mode === 'auto') field.value = field.dataset.lastValidMoney = quote ? quote.amountWon.toLocaleString('ko-KR') : '';
    const label = mode === 'auto' ? (quote ? (likely ? '자동계산 · 유력' : '자동계산') : '확인 필요') : mode === 'confirmed' ? '고지액 확정' : '직접입력';
    setText(badge, label);
    badge.classList.toggle('is-auto', mode === 'auto' && !!quote);
    get('confirm').disabled = !field.value.trim();
    setText(get('standard-state'), s.valuation.waiting() ? '조회 중' : standardWon == null ? '미입력'
      : won(standardWon)+(quote ? (quote.standardApplied ? ' 적용' : ' · 과세표준보다 낮음') : ''));
    const notes = [dated ? acquiredOn + ' 기준' : '매입 날짜 확인 필요'];
    if (quote) {
      if (standardWon == null) notes.push('시가표준액 미입력 · 시가표준액이 더 높으면 세액이 늘 수 있습니다.');
      else if (likely) notes.push('유력한 고시 후보의 시가표준액을 적용했습니다. 등록증과 고시표를 확인하세요.');
      if (acquiredOn > tax.rules.inventoryUntil) notes.push('상품용 감면 기간이 끝난 취득일입니다.');
    }
    if (!field.value && !s.error) notes.push('금액을 입력하지 않으면 미확인으로 남습니다.');
    setText(get('hint'),notes.join(' · '));
    // Version 2 records how the estimate was obtained. Never reactivate a
    // version 1 calculator in a legacy client when opening this vehicle.
    const provisional = !!quote && (likely || standardWon == null || valuation?.standardSource === 'initialPrice' ||
      (valuation?.standardSource === 'db' && !!valuation.calculation?.warning));
    setText(s.summary, '예상 매입취득세 · '+(field.value ? field.value+'원 ('+label+')' : '확인 필요 · 미입력')+
      (provisional ? ' · 잠정·시가표준액 확인 필요' : ''));
    s.snapshot = field.value ? {version:2, mode, ...input, stock:true, basis:invoice ? 'supply' : 'price',
      basisWon:quote?.supplyWon ?? supplyWon, supplySource:quote?.supplySource || null, purchaseDate:acquiredOn, ruleId:quote?.ruleId || null,
      ...(valuation ? {valuation} : {}),provisional,...(quote ? {appliedBaseWon:quote.baseWon,rate:quote.rate,relief:quote.relief} : {})} : null;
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
