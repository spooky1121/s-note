// The only posted cost is costs.acquisitionTax. Keep the purchase assumptions
// outside costs so neither the legacy money codec nor totals count them twice.
(function () {
  'use strict';
  const tax = window.SnoteInventoryAcquisitionTax;
  const sessions = new Map();
  const by = id => document.getElementById(id);
  const won = n => n.toLocaleString('ko-KR') + '원';
  const reliefLabel = {
    none:'감면 없음', minimum:'소액 부징수', stockExempt:'상품용 전액 면제', stock85:'상품용 85% 감면',
    electric:'전기차 감면', lightPassenger:'경승용 감면', lightCommercial:'경형 감면'
  };
  function setText(el, value) { if (el.textContent !== value) el.textContent = value; }
  function dismissNotice() { by('purchase-tax-notice')?.remove(); }
  function notice(s) {
    dismissNotice();
    const el = document.createElement('div');
    el.id = 'purchase-tax-notice';
    el.setAttribute('role','status');
    el.textContent = '예상 취득세이며, 실제 계산과 오차가 있을수 있습니다.';
    s.panel.append(el);
    setTimeout(() => el.remove(), 4500);
  }
  function reset(prefix) {
    const old = sessions.get(prefix);
    if (!old) return;
    old.events.abort();
    old.panel.remove();
    old.title.textContent = old.originalTitle;
    old.badge.remove();
    sessions.delete(prefix);
  }
  function editable(s) {
    if (!s.panel.isConnected || !['admin','dealer'].includes(currentUser?.role) || s.actor !== currentUser) return false;
    if (!s.car) return by('overlay').classList.contains('open') && window.SnotePurchaseRegistration?.mode() !== 'sale';
    const context = snoteVehicleContext();
    return context?.car === s.car && context.opening === s.opening && s.car.status !== '판매완료'
      && !window.SnoteSharedVehicleDetail?.active() && (!context.cloud || window.snoteVehicleEditBridge?.context(String(context.id))?.canWrite === true);
  }
  function mount(prefix, car) {
    reset(prefix);
    if (!['admin','dealer'].includes(currentUser?.role)) return;
    const field = by(prefix+'-acquisitionTax'), grid = field?.closest('.cost-fieldgrid,#detail-cost-fields');
    if (!grid || car && (car.status === '판매완료' || !canManageCar(car))) return;
    const badge = document.createElement('span');
    badge.id = prefix+'-tax-badge';
    badge.className = 'purchase-tax-badge';
    const wrapper = car ? field.closest('label') : field.closest('.formitem');
    const label = car ? wrapper : wrapper.querySelector('label');
    const title = label.firstChild, originalTitle = title.textContent;
    if (car) {
      const caption = document.createElement('span');
      caption.append(title,badge);
      field.before(caption);
    } else label.append(badge);
    const panel = document.createElement('section');
    panel.className = 'purchase-tax';
    panel.id = prefix+'-tax';
    panel.setAttribute('aria-label','매입 취득세 계산 기준');
    const id = name => prefix+'-tax-'+name;
    const get = name => by(id(name));
    panel.innerHTML = `
      <input type="hidden" id="${id('mode')}">
      <div class="purchase-tax-head"><strong>취득세 계산 기준</strong>
        <div><button type="button" id="${id('confirm')}">고지액 확정</button>
          <button type="button" id="${id('restore')}" hidden>자동계산 복원</button></div></div>
      <div class="purchase-tax-row">
        <label>등록증상 차종<select id="${id('category')}"></select></label>
        <label>용도<select id="${id('use')}"><option value="private">비영업용</option><option value="business">영업용</option></select></label>
      </div>
      <label class="purchase-tax-check"><input type="checkbox" id="${id('stock')}">상품용 감면 적용 (등록 매매업자의 매매용 중고차)</label>
      <details>
        <summary>시가표준액 · 부가세 · 기타 감면</summary>
        <div class="purchase-tax-row">
          <label>취득가격 기준<select id="${id('basis')}"><option value="price">차대금 전액</option><option value="supply">실제 공급가액</option><option value="custom">직접 입력</option></select></label>
          <label hidden><span id="${id('caption')}"></span><input id="${id('base')}" type="text" inputmode="numeric" class="detail-money-input" autocomplete="off" placeholder="원 단위"></label>
        </div>
        <label hidden>증빙상 부가세 (원)<input id="${id('vat-amount')}" class="detail-money-input" inputmode="numeric" type="text" autocomplete="off"></label>
        <label class="purchase-tax-check" hidden><input type="checkbox" id="${id('vat')}">부가세 포함 차대금으로, 증빙에서 공급가액과 부가세를 확인했습니다.</label>
        <div class="purchase-tax-row">
          <label>시가표준액 (원)<input id="${id('standard')}" type="text" inputmode="numeric" class="detail-money-input" autocomplete="off" placeholder="확인 시 입력"></label>
          <label>확인한 법정 예외<select id="${id('exception')}"><option value="">해당 없음</option></select></label>
        </div>
        <label class="purchase-tax-check"><input type="checkbox" id="${id('missing')}">신고가액 없음</label>
        <small>신고가액이 없거나 시가표준액보다 낮으면 시가표준액을 적용합니다. 법인장부만으로는 예외가 인정되지 않습니다.</small>
        <label class="purchase-tax-check"><input type="checkbox" id="${id('electric')}">고시 대상 전기차 감면 요건 충족</label>
        <label class="purchase-tax-check" hidden><input type="checkbox" id="${id('light')}">경형자동차 별도 감면 요건 충족</label>
        <small>매입일 기준으로 적용 가능한 감면 중 가장 유리한 한 가지만 적용합니다.</small>
      </details>
      <div class="purchase-tax-result" id="${id('result')}" role="status"></div>
      <small id="${id('hint')}"></small>`;
    // The same editable cost input follows its calculation settings.
    grid.prepend(panel,wrapper);
    for (const [key,label] of Object.entries(tax.categories)) get('category').add(new Option(label,key));
    for (const [key,label] of Object.entries(tax.exceptions)) get('exception').add(new Option(label,key));
    const saved = car?.inventoryAcquisitionTax;
    const price = by(prefix+'-buy'), date = by(prefix+'-purchase-date');
    const currentAmount = readDetailMoney(field.value);
    // A legacy, externally adjusted, or no longer reproducible cost stays fixed.
    const known = saved?.version === 1;
    let auto = false;
    if (known && saved.mode === 'auto' && saved.ruleId === tax.rules.id
        && saved.priceWon === readDetailMoney(price.value) && (date.value || '') === saved.purchaseDate) {
      try { auto = tax.calculate(saved).amountWon === currentAmount; } catch { /* preserve stored amount */ }
    }
    const locked = known && ['manual','confirmed'].includes(saved.mode) ? saved.mode : 'recorded';
    get('mode').value = !car || auto ? 'auto' : locked;
    get('category').value = saved?.category ?? 'passenger';
    get('use').value = saved?.use ?? 'private';
    get('stock').checked = saved?.stock ?? true;
    get('basis').value = saved?.basis ?? 'price';
    get('base').value = detailMoneyValue(saved?.basisWon);
    get('vat').checked = saved?.vatConfirmed === true;
    get('vat-amount').value = detailMoneyValue(saved?.vatWon);
    get('standard').value = detailMoneyValue(saved?.standardWon);
    get('exception').value = saved?.exception ?? '';
    get('missing').checked = saved?.noDeclaration === true;
    get('electric').checked = saved?.electric === true;
    get('light').checked = saved?.lightRelief === true;
    const events = new AbortController();
    const s = {actor:currentUser, car, opening:car && snoteVehicleContext()?.opening, price, date, panel, badge, title, originalTitle, field, get, events,
      asOf:tax.date(saved?.acquiredOn) ? saved.acquiredOn : todayLocal(), lastPrice:readDetailMoney(price.value), notified:!!car};
    sessions.set(prefix,s);
    if (!editable(s)) { reset(prefix); return; }
    if (car?.costs?.acquisitionTax === 0 && !currentAmount) field.value = '0';
    const refresh = () => car ? updateDetailSummary() : updateAddSummary();
    const {signal} = events;
    // Capture before the existing oninput summary reads the submitted amount.
    field.addEventListener('input', () => {
      get('mode').value = 'manual';
      dismissNotice();
    }, {capture:true,signal});
    get('confirm').addEventListener('click', () => {
      if (!editable(s) || !field.value.trim() || !tax.validWon(readDetailMoney(field.value))) return;
      get('mode').value = 'confirmed';
      dismissNotice();
      refresh();
    }, {signal});
    get('restore').addEventListener('click', () => {
      if (!editable(s)) return;
      get('mode').value = 'auto';
      s.notified = false;
      refresh();
    }, {signal});
    // Registration already listens to all form inputs.
    if (car) for (const type of ['input','change']) panel.addEventListener(type, refresh, {signal});
    for (const key of ['base','vat-amount']) get(key).addEventListener('input', () => { get('vat').checked = false; }, {signal});
    get('basis').addEventListener('input', () => { get('base').value = get('vat-amount').value = ''; get('vat').checked = false; }, {signal});
  }
  function sync(prefix, {strict=false}={}) {
    const s = sessions.get(prefix);
    if (!s || !editable(s)) return;
    const {get, price, date, field, badge, panel} = s;
    const mode = get('mode').value, basis = get('basis').value, category = get('category').value, use = get('use').value;
    const priceWon = readDetailMoney(price.value);
    if (priceWon !== s.lastPrice) {
      get('vat').checked = false;
      s.lastPrice = priceWon;
    }
    const light = tax.isLight(category) && !(category === 'lightPassenger' && use === 'business');
    if (!light) get('light').checked = false;
    get('light').parentElement.hidden = !light;
    const noDeclaration = get('missing').checked, exception = get('exception').value;
    const standardOnly = noDeclaration && !exception;
    get('basis').parentElement.parentElement.hidden = standardOnly;
    get('base').parentElement.hidden = basis === 'price';
    get('vat-amount').parentElement.hidden = get('vat').parentElement.hidden = standardOnly || basis !== 'supply';
    setText(get('caption'), basis === 'supply' ? '공급가액 (원)' : '과세표준 (원)');
    get('restore').hidden = mode === 'auto';
    get('confirm').hidden = mode === 'confirmed';
    setText(s.title, (mode === 'auto' ? '예상 ' : '') + s.originalTitle);
    setText(badge, {auto:'자동계산',manual:'직접입력',confirmed:'고지액 확정',recorded:'기존 금액'}[mode]);
    badge.classList.toggle('is-auto',mode === 'auto');
    const input = {priceWon, noDeclaration, exception,
      standardWon:get('standard').value ? readDetailMoney(get('standard').value) : null,
      vatWon:basis === 'supply' ? readDetailMoney(get('vat-amount').value) : null, acquiredOn:date.value || s.asOf, category, use, stock:get('stock').checked,
      basis, basisWon:basis === 'price' ? null : readDetailMoney(get('base').value),
      vatConfirmed:basis === 'supply' && get('vat').checked, electric:get('electric').checked, lightRelief:light && get('light').checked};
    const result = get('result'), hint = get('hint');
    let quote;
    try {
      quote = tax.calculate(input);
      result.classList.remove('is-error');
      setText(result, `${mode === 'auto' ? '예상 취득세' : '자동계산 시 예상 취득세'} ${won(quote.amountWon)} · ${quote.standardApplied ? '시가표준액' : '과세표준'} ${won(quote.baseWon)} × ${quote.rate}% · ${reliefLabel[quote.relief]}`);
      if (mode === 'auto') {
        field.value = quote.amountWon.toLocaleString('ko-KR');
        field.dataset.lastValidMoney = field.value;
        if (!s.notified && priceWon > 0) { notice(s); s.notified = true; }
      }
    } catch (error) {
      result.classList.add('is-error');
      setText(result,error.message);
      if (mode === 'auto') {
        field.value = field.dataset.lastValidMoney = '';
        get('confirm').disabled = true;
        setText(hint, '계산 기준을 확인하거나 고지세액을 직접 입력하세요.');
        if (strict) {
          if (basis !== 'price' || standardOnly) panel.querySelector('details').open = true;
          error.field = error.message.includes('시가표준액') ? get('standard') : basis === 'price' ? field : basis === 'supply' && !input.vatConfirmed ? get('vat') : get('base');
          throw error;
        }
      }
    }
    get('confirm').disabled = !field.value.trim() || (mode === 'auto' && !price.value.trim() && basis === 'price' && !standardOnly);
    const notes = [input.acquiredOn + ' 기준'];
    if (!input.standardWon && !exception && !noDeclaration) notes.push('시가표준액 미확인');
    if (exception) notes.push('법정 예외 적용');
    if (input.stock && input.acquiredOn > tax.rules.inventoryUntil) notes.push('상품용 감면 기간 종료');
    if (input.electric && input.acquiredOn > tax.rules.electricUntil) notes.push('전기차 감면 기간 확인 필요');
    if (input.lightRelief && input.acquiredOn > tax.rules.lightUntil) notes.push('경형 감면 기간 종료');
    notes.push(mode === 'auto' ? '실제 고지액이 다르면 취득세를 직접 수정하세요.' : '자동계산 복원 전까지 입력한 취득세를 유지합니다.');
    if (field.closest('[hidden][data-cost-setting]')) notes.push('비용 설정에서 취득세를 표시하면 직접 수정할 수 있습니다.');
    setText(hint,notes.join(' · '));
    if (mode === 'recorded') return;
    return {version:1, mode, ...input, purchaseDate:date.value, ruleId:quote?.ruleId || null};
  }
  window.SnotePurchaseTax = Object.freeze({sync, startNew:purchase => purchase ? mount('new') : reset('new'),
    startDetail:car => car ? mount('detail',car) : reset('detail'), dismissNotice});
})();
