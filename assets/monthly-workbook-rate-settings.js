// This module is imported only when the dealer rate settings button is opened.
// Authentication and all storage stay in the source-pinned parent provider.
export const DEALER_RATE_MAX = 999999999999;
const FIELDS = ['buyRate', 'sellRate', 'yardRate'];
const LABELS = { buyRate: '매입 수수료', sellRate: '매도 수수료', yardRate: '마당비' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const REQUEST_TIMEOUT = 30000;
const COPY = {
  NETWORK: '서버 응답을 확인하지 못했습니다. 입력 내용은 유지됩니다.',
  INVALID_DATA: '단가 자료 형식을 확인하지 못했습니다. 입력 내용은 유지됩니다.',
  FORBIDDEN: '딜러 단가를 변경할 권한이 없습니다.',
  CONTEXT_CHANGED: '로그인 또는 회사 연결이 변경되었습니다. 이 화면을 다시 열어 주세요.',
  CONFLICT: '다른 화면에서 이 월의 단가를 변경했습니다. 서버 단가를 확인한 뒤 저장해 주세요.'
};
let stylesheet;
let activeSession;
let opening = 0;

function failure(code) { const error = new Error(COPY[code] || COPY.NETWORK); error.code = code; return error; }
function plain(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
function copy(value) { return structuredClone(value); }
function own(value, key) { return Object.prototype.hasOwnProperty.call(value, key); }
function rateRecord(value) {
  if (!plain(value) || Object.keys(value).length !== FIELDS.length || FIELDS.some(field => !own(value, field))) throw failure('INVALID_DATA');
  const checked = {};
  for (const field of FIELDS) {
    const rate = value[field];
    if (rate !== null && (!Number.isSafeInteger(rate) || rate < 0 || rate > DEALER_RATE_MAX)) throw failure('INVALID_DATA');
    checked[field] = rate;
  }
  return checked;
}

/** A blank field is unset. Zero is an explicit rate; signs, commas and decimals are rejected. */
export function parseDealerRate(raw) {
  if (typeof raw !== 'string') throw failure('INVALID_DATA');
  const text = raw.trim();
  if (!text) return null;
  if (!/^\d+$/.test(text)) throw failure('INVALID_DATA');
  const value = Number(text);
  if (!Number.isSafeInteger(value) || value > DEALER_RATE_MAX) throw failure('INVALID_DATA');
  return value;
}

/** Validate the whole map, including inactive dealers that must survive an edit. */
export function validateDealerRateSnapshot(value, { scope, month }) {
  if (!plain(value) || !scope || !MONTH.test(month) || value.month !== month || value.companyId !== scope.companyId || value.userId !== scope.userId || !Number.isSafeInteger(value.version) || value.version < 0 || !plain(value.rates)) throw failure('INVALID_DATA');
  const entries = Object.entries(value.rates);
  if (entries.length > 2000 || (value.version === 0 && entries.length)) throw failure('INVALID_DATA');
  const rates = {};
  for (const [memberId, record] of entries) {
    if (!UUID.test(memberId)) throw failure('INVALID_DATA');
    rates[memberId] = rateRecord(record);
  }
  return { companyId: value.companyId, userId: value.userId, month, version: value.version, rates };
}

function equalRates(left, right) {
  const ids = Object.keys(left);
  return ids.length === Object.keys(right).length && ids.every(id => own(right, id) && FIELDS.every(field => left[id][field] === right[id][field]));
}
function currentDealers(dealers) {
  if (!Array.isArray(dealers) || dealers.length > 2000) throw failure('INVALID_DATA');
  const seen = new Set();
  return dealers.filter(dealer => dealer?.active !== false).map(dealer => {
    if (!plain(dealer) || !UUID.test(dealer.memberId) || seen.has(dealer.memberId) || typeof dealer.name !== 'string' || dealer.name.length > 300) throw failure('INVALID_DATA');
    seen.add(dealer.memberId);
    return { memberId: dealer.memberId, name: dealer.name || '이름 없음' };
  });
}
function loadStyles() {
  if (stylesheet) return stylesheet;
  stylesheet = new Promise((resolve, reject) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = new URL('./monthly-workbook-rate-settings.css?v=2.344', import.meta.url).href;
    const timer = setTimeout(() => failed(), 15000);
    const failed = () => { clearTimeout(timer); link.remove(); stylesheet = null; reject(failure('NETWORK')); };
    link.onload = () => { clearTimeout(timer); resolve(); };
    link.onerror = failed;
    document.head.append(link);
  });
  return stylesheet;
}
function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function requestId() {
  const random = new Uint32Array(4);
  crypto.getRandomValues(random);
  return 'monthly-rate-' + [...random].map(value => value.toString(36)).join('-');
}

/**
 * Return {close, closed, status} after opening the dialog. `closed` resolves to
 * {state, snapshot?}. onSaved receives only a validated current-month snapshot.
 */
export async function openDealerRateSettings({ scope, month, dealers, isCurrent, onSaved } = {}) {
  if (!scope || scope.canEdit !== true || scope.mode !== 'cloud' || typeof scope.key !== 'string' || !scope.key || typeof scope.companyId !== 'string' || !scope.companyId || typeof scope.userId !== 'string' || !scope.userId || window.parent === window) throw failure('FORBIDDEN');
  if (!MONTH.test(month) || typeof isCurrent !== 'function' || (onSaved !== undefined && typeof onSaved !== 'function')) throw failure('INVALID_DATA');
  const people = currentDealers(dealers);
  const identity = { key: scope.key, companyId: scope.companyId, userId: scope.userId };
  const parent = window.parent;
  const origin = location.origin;
  const epoch = ++opening;
  const contextCurrent = () => {
    try { return epoch === opening && scope.key === identity.key && scope.companyId === identity.companyId && scope.userId === identity.userId && scope.canEdit === true && scope.mode === 'cloud' && isCurrent() === true; }
    catch { return false; }
  };
  activeSession?.close('replaced');
  if (!contextCurrent()) throw failure('CONTEXT_CHANGED');
  await loadStyles();
  if (!contextCurrent()) throw failure('CONTEXT_CHANGED');

  const dialog = element('dialog', 'monthly-rate-dialog');
  dialog.id = 'monthly-dealer-rate-dialog';
  dialog.setAttribute('aria-labelledby', 'monthly-rate-title');
  dialog.setAttribute('aria-describedby', 'monthly-rate-description');
  const form = element('form', 'monthly-rate-form');
  form.noValidate = true;
  const heading = element('div', 'monthly-rate-heading');
  const headingCopy = element('div');
  const title = element('h2', '', '딜러 단가 설정');
  title.id = 'monthly-rate-title';
  const subtitle = element('p', '', Number(month.slice(0, 4)) + '년 ' + Number(month.slice(5)) + '월 · 원/대');
  const closeButton = element('button', 'monthly-rate-close', '×');
  closeButton.type = 'button';
  closeButton.setAttribute('aria-label', '딜러 단가 설정 닫기');
  headingCopy.append(title, subtitle);
  heading.append(headingCopy, closeButton);
  const description = element('p', 'monthly-rate-description', '선택한 월에만 적용됩니다. 매입 수수료는 매입 대수, 매도 수수료와 마당비는 매도 대수로 계산합니다. 빈칸은 미설정, 0은 0원입니다.');
  description.id = 'monthly-rate-description';
  const rows = element('div', 'monthly-rate-rows');
  const inputs = new Map();
  for (const dealer of people) {
    const row = element('fieldset', 'monthly-rate-row');
    row.dataset.memberId = dealer.memberId;
    row.append(element('legend', '', dealer.name));
    const fields = element('div', 'monthly-rate-fields');
    const byField = {};
    for (const field of FIELDS) {
      const label = element('label', 'monthly-rate-field');
      const input = element('input', 'monthly-rate-input');
      input.type = 'text'; input.inputMode = 'numeric'; input.autocomplete = 'off'; input.maxLength = 16;
      input.dataset.field = field;
      input.placeholder = '미설정';
      input.setAttribute('aria-label', dealer.name + ' ' + LABELS[field] + ' (원/대)');
      const remote = element('span', 'monthly-rate-remote');
      remote.hidden = true;
      label.append(element('span', '', LABELS[field] + ' (원/대)'), input, remote);
      fields.append(label);
      byField[field] = { input, remote };
    }
    inputs.set(dealer.memberId, byField);
    row.append(fields); rows.append(row);
  }
  if (!people.length) rows.append(element('p', 'monthly-rate-empty', '등록된 딜러가 없습니다.'));
  const status = element('p', 'monthly-rate-status', '이 월의 단가를 불러오고 있습니다.');
  status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
  const actions = element('div', 'monthly-rate-actions');
  const reviewButton = element('button', 'button monthly-rate-review', '다시 불러오기');
  reviewButton.type = 'button'; reviewButton.hidden = true;
  const saveButton = element('button', 'button primary monthly-rate-save', '저장');
  saveButton.type = 'submit';
  actions.append(reviewButton, saveButton);
  form.append(heading, description, rows, status, actions);
  dialog.append(form);

  let disposed = false, busy = false, loaded = null, pending = null, uncertain = null, requiresReview = false, callbackBusy = false, invalidDraft = false;
  let resolveClosed;
  const closed = new Promise(resolve => { resolveClosed = resolve; });
  const state = { value: 'loading' };
  function current() { return !disposed && contextCurrent(); }
  function check() { if (current()) return true; close('context-changed'); return false; }
  function report(text, kind = '') { status.textContent = text; status.dataset.state = kind; }
  function controls() {
    for (const fields of inputs.values()) for (const { input } of Object.values(fields)) input.disabled = !loaded || busy || !!uncertain || callbackBusy;
    saveButton.disabled = !loaded || !people.length || busy || !!uncertain || requiresReview || callbackBusy;
    reviewButton.disabled = busy || callbackBusy;
    dialog.setAttribute('aria-busy', String(busy || callbackBusy));
  }
  function endRequest() { if (pending) clearTimeout(pending.timer); pending = null; busy = false; }
  function close(reason = 'cancelled', snapshot) {
    if (disposed) return;
    disposed = true; endRequest(); clearInterval(guardTimer);
    window.removeEventListener('message', receive);
    window.removeEventListener('pagehide', pagehide);
    if (dialog.open) dialog.close();
    dialog.remove();
    if (activeSession === handle) activeSession = null;
    state.value = reason;
    resolveClosed({ state: reason, ...(snapshot ? { snapshot: copy(snapshot) } : {}) });
  }
  const handle = { close, closed, get status() { return state.value; } };
  function showRemote(snapshot) {
    for (const [memberId, fields] of inputs) for (const field of FIELDS) {
      const value = snapshot.rates[memberId]?.[field] ?? null;
      const remote = fields[field].remote;
      remote.textContent = '서버: ' + (value === null ? '미설정' : value.toLocaleString('ko-KR') + '원');
      remote.hidden = false;
    }
  }
  function populate(snapshot) {
    for (const [memberId, fields] of inputs) for (const field of FIELDS) {
      const value = snapshot.rates[memberId]?.[field];
      fields[field].input.value = value == null ? '' : String(value);
      fields[field].input.removeAttribute('aria-invalid');
    }
  }
  async function saved(snapshot) {
    if (!check()) return;
    loaded = snapshot; uncertain = null; requiresReview = false; callbackBusy = true; controls();
    state.value = 'saved';
    try {
      if (onSaved) await onSaved(copy(snapshot));
      if (!check()) return;
      close('saved', snapshot);
    } catch {
      if (!check()) return;
      callbackBusy = false;
      report('단가는 저장되었습니다. 월정산에 적용하지 못했으므로 화면을 다시 확인해 주세요.', 'error');
      controls();
    }
  }
  function request(kind, detail = {}, purpose = '') {
    if (!check() || pending || callbackBusy) return;
    const id = requestId();
    const message = { type: 'SNOTE_MONTHLY_RATE_' + kind, contextKey: identity.key, requestId: id, month, ...detail };
    pending = { id, kind, detail: copy(detail), purpose, timer: null };
    pending.timer = setTimeout(() => {
      if (!check() || pending?.id !== id) return;
      const failedRequest = pending; endRequest();
      if (failedRequest.kind === 'SAVE') uncertain = failedRequest.detail;
      requiresReview = !!loaded;
      state.value = 'error';
      report(COPY.NETWORK + (uncertain ? ' 저장 결과를 먼저 확인해 주세요.' : ''), 'error');
      reviewButton.textContent = uncertain ? '저장 결과 확인' : loaded ? '서버 단가 확인' : '다시 불러오기';
      reviewButton.hidden = false; controls();
    }, REQUEST_TIMEOUT);
    busy = true; state.value = kind === 'SAVE' ? 'saving' : 'loading'; controls();
    report(kind === 'SAVE' ? '단가를 저장하고 있습니다.' : uncertain ? '서버에서 저장 결과를 확인하고 있습니다.' : '이 월의 단가를 불러오고 있습니다.');
    parent.postMessage(message, origin);
  }
  async function receive(event) {
    if (event.source !== parent || event.origin !== origin || !plain(event.data)) return;
    const data = event.data;
    if (data.type === 'SNOTE_MONTHLY_WORKBOOK_RESET' || (data.type === 'SNOTE_MONTHLY_WORKBOOK_INIT' && (data.context?.key !== identity.key || data.context?.companyId !== identity.companyId || data.context?.userId !== identity.userId || data.context?.canEdit !== true || data.context?.mode !== 'cloud'))) { close('context-changed'); return; }
    if (data.type !== 'SNOTE_MONTHLY_RATE_RESULT' || !pending || data.contextKey !== identity.key || data.requestId !== pending.id || data.month !== month || !check()) return;
    const completed = pending; endRequest();
    if ((completed.kind === 'LOAD' && data.state === 'loaded') || (completed.kind === 'SAVE' && data.state === 'saved')) {
      let snapshot;
      try {
        snapshot = validateDealerRateSnapshot(data.snapshot, { scope: identity, month });
        if (completed.kind === 'SAVE' && (!equalRates(snapshot.rates, completed.detail.rates) || snapshot.version !== completed.detail.expectedVersion + 1)) throw failure('INVALID_DATA');
      } catch {
        if (completed.kind === 'SAVE') uncertain = completed.detail;
        requiresReview = !!loaded; state.value = 'error'; report(COPY.INVALID_DATA, 'error');
        reviewButton.textContent = uncertain ? '저장 결과 확인' : '다시 불러오기'; reviewButton.hidden = false; controls(); return;
      }
      if (completed.kind === 'SAVE') { await saved(snapshot); return; }
      if (uncertain && equalRates(snapshot.rates, uncertain.rates) && snapshot.version === uncertain.expectedVersion + 1) { await saved(snapshot); return; }
      const reviewing = !!loaded;
      loaded = snapshot; uncertain = null; requiresReview = false;
      if (reviewing) showRemote(snapshot); else populate(snapshot);
      state.value = 'ready'; reviewButton.hidden = true;
      report(reviewing ? '서버 단가를 확인했습니다. 입력한 단가와 비교한 뒤 저장해 주세요.' : '숫자만 입력해 주세요. 이 월의 단가만 저장합니다.');
      controls(); return;
    }
    const code = data.state === 'conflict' ? 'CONFLICT' : ['NETWORK', 'INVALID_DATA', 'FORBIDDEN', 'CONTEXT_CHANGED'].includes(data.code) ? data.code : 'NETWORK';
    if (code === 'CONTEXT_CHANGED' || code === 'FORBIDDEN') { close('context-changed'); return; }
    if (completed.kind === 'SAVE' && code !== 'CONFLICT') uncertain = completed.detail;
    requiresReview = !!loaded; state.value = code === 'CONFLICT' ? 'conflict' : 'error';
    report(COPY[code] + (uncertain ? ' 저장 결과를 먼저 확인해 주세요.' : ''), 'error');
    reviewButton.textContent = uncertain ? '저장 결과 확인' : loaded ? '서버 단가 확인' : '다시 불러오기';
    reviewButton.hidden = false; controls();
  }
  for (const fields of inputs.values()) for (const { input } of Object.values(fields)) input.addEventListener('input', () => {
    if (!check()) return;
    try { parseDealerRate(input.value); input.removeAttribute('aria-invalid'); } catch { /* Show errors when saving. */ }
    if (invalidDraft && !rows.querySelector('[aria-invalid=true]')) {
      invalidDraft = false;
      report('숫자만 입력해 주세요. 이 월의 단가만 저장합니다.');
    }
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!check() || saveButton.disabled || !loaded) return;
    const rates = copy(loaded.rates);
    let firstInvalid;
    for (const [memberId, fields] of inputs) {
      const record = {};
      for (const field of FIELDS) {
        const input = fields[field].input;
        try { record[field] = parseDealerRate(input.value); input.removeAttribute('aria-invalid'); }
        catch { input.setAttribute('aria-invalid', 'true'); firstInvalid ||= input; }
      }
      if (!firstInvalid && (own(rates, memberId) || FIELDS.some(field => record[field] !== null))) rates[memberId] = record;
    }
    if (firstInvalid) { invalidDraft = true; report('단가는 0 이상 999,999,999,999 이하의 정수로 입력해 주세요. 쉼표와 소수점은 사용할 수 없습니다.', 'error'); firstInvalid.focus(); return; }
    invalidDraft = false;
    if (Object.keys(rates).length > 2000) { report(COPY.INVALID_DATA, 'error'); return; }
    if (equalRates(rates, loaded.rates)) { void saved(loaded); return; }
    request('SAVE', { expectedVersion: loaded.version, rates });
  });
  reviewButton.addEventListener('click', () => request('LOAD', {}, loaded ? 'review' : 'initial'));
  closeButton.addEventListener('click', () => close());
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  dialog.addEventListener('close', () => close());
  const pagehide = () => close();
  const guardTimer = setInterval(check, 200);
  window.addEventListener('pagehide', pagehide);
  window.addEventListener('message', receive);
  activeSession = handle;
  document.body.append(dialog);
  controls();
  dialog.showModal();
  request('LOAD', {}, 'initial');
  return handle;
}
