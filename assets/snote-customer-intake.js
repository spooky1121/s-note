(function () {
  'use strict';

  const API = '/api/customer-intake';
  const FIELDS = ['zc72-name', 'zc72-phone', 'zc72-address', 'zc73-address-detail',
    'zc72-mailing', 'zc73-mailing-detail', 'zc74-same-address',
    'zc74-refund-bank', 'zc74-refund-account', 'zc74-refund-holder', 'zc72-rrn'];
  let state = null;
  let sequence = 0, addressFitFrame = null, addressFitTop = false;
  const byId = id => document.getElementById(id);
  const text = value => typeof value === 'string' ? value : '';
  const digits = value => String(value || '').replace(/\D/g, '');
  const phoneFormat = value => typeof zc72PhoneFormat === 'function' ? zc72PhoneFormat(value) : text(value);

  function node(tag, className, content) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (content !== undefined) element.textContent = content;
    return element;
  }

  function button(label, className, action) {
    const element = node('button', className, label);
    element.type = 'button';
    element.addEventListener('click', action);
    return element;
  }

  function currentContext() {
    const user = typeof currentUser !== 'undefined' ? currentUser : null;
    const carId = typeof zc72SaleCarId !== 'undefined' ? zc72SaleCarId : null;
    const activeId = window.snoteWorkActiveId?.() ?? (typeof activeCarId !== 'undefined' ? activeCarId : null);
    const work = window.SnoteContractWork?.context?.(carId);
    const available = !work || window.SnoteContractWork?.current?.(work) === true;
    const car = available ? window.snoteWorkCar?.(carId) || (typeof cars !== 'undefined' && Array.isArray(cars) ? cars.find(item => item.id === carId) : null) : null;
    return { user, carId, activeId, car, cloud: window.zc86Cloud };
  }

  function isCurrent(s) {
    if (state !== s || s.id !== sequence || byId('zc72-sale-modal')?.hidden !== false) return false;
    const context = currentContext();
    return context.user?.username === s.username && context.user?.role === s.role &&
      context.carId === s.carId && context.activeId === s.carId &&
      context.car?.ownerId === s.username && context.cloud === s.cloud && context.cloud?.ready === true;
  }

  function formValues() {
    return JSON.stringify(FIELDS.map(id => {
      const element = byId(id);
      return element?.type === 'checkbox' ? element.checked : element?.value || '';
    }));
  }

  function submissionKey(item) {
    const time = new Date(item?.submittedAt || '').getTime();
    return text(item?.id) + '|' + (Number.isFinite(time) ? String(time) : text(item?.submittedAt));
  }

  const customerName = value => text(value).trim().replace(/\s+/g, ' ');

  // Only an imported authenticated request may replace the saved original signature.
  // Merely receiving another request must not attach its signature to the current draft.
  function fitSaleAddresses(resetTop = false) {
    addressFitTop = addressFitTop || resetTop;
    if (addressFitFrame !== null) return;
    addressFitFrame = window.requestAnimationFrame(() => {
      addressFitFrame = null;
      const top = addressFitTop; addressFitTop = false;
      if (byId('zc72-sale-modal')?.hidden !== false) return;
      for (const id of ['zc72-address', 'zc72-mailing']) {
        const field = byId(id); if (!field || !field.getBoundingClientRect().width) continue;
        field.style.overflowY = 'hidden'; field.style.height = 'auto';
        const style = getComputedStyle(field), border = (parseFloat(style.borderTopWidth) || 0) + (parseFloat(style.borderBottomWidth) || 0);
        const minimum = parseFloat(style.minHeight) || 68, maximum = parseFloat(style.maxHeight) || 180;
        const content = field.scrollHeight + border, height = Math.min(maximum, Math.max(minimum, content));
        field.style.height = Math.ceil(height) + 'px';
        field.style.overflowY = content > maximum ? 'auto' : 'hidden';
        if (top || content <= maximum) field.scrollTop = 0;
      }
    });
  }

  function receiptDetailsValue(value) {
    const keys=['children','business','privacyConsent','insuranceConfirmed','delegationConfirmed','cashConfirmed','consentVersion'];
    if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==keys.length||keys.some(key=>!Object.hasOwn(value,key))||value.consentVersion!=='receipt-v1'||
      ![null,'none','two','three'].includes(value.children)||![null,'invoice','cash'].includes(value.business)||
      ['privacyConsent','insuranceConfirmed','delegationConfirmed','cashConfirmed'].some(key=>typeof value[key]!=='boolean'))return null;
    return Object.fromEntries(keys.map(key=>[key,value[key]]));
  }
  const jointOwnershipFields = value => typeof value?.jointOwnership === 'boolean' ? {jointOwnership:value.jointOwnership} : {};
  function renderReceiptDetails(s,value) {
    if(!isCurrent(s))return;
    let panel=byId('snote-sale-receipt-details');
    if(!panel){panel=node('section','snote-sale-receipt-details');panel.id='snote-sale-receipt-details';panel.setAttribute('aria-label','고객이 제출한 인수증 정보');s.signature.before(panel);}
    panel.replaceChildren();const receipt=receiptDetailsValue(value);panel.hidden=!receipt;
    if(!receipt)return;
    panel.append(node('strong','','인수증 입력 정보'));
    const choices=node('p','snote-sale-receipt-choices');
    choices.textContent='다자녀: '+({none:'없음',two:'2자녀',three:'3자녀'}[receipt.children]||'미선택')+' · 사업자: '+({invoice:'세금계산서',cash:'현금영수증'}[receipt.business]||'미선택');panel.append(choices);
    const list=node('ul','snote-sale-receipt-checks');
    for(const [key,label] of [['privacyConsent','개인정보 수집 동의'],['insuranceConfirmed','차량 인수·보증보험 확인'],['delegationConfirmed','이전등록 대행 위임'],['cashConfirmed','현금영수증 발급 동의']]){
      if (key==='cashConfirmed' && receipt.business==='invoice') continue;
      const item=node('li',receipt[key]?'is-confirmed':'',label+' · '+(receipt[key]?'확인':'미확인'));list.append(item);
    }
    panel.append(list);
  }

  function signatureForSave(customer) {
    const s = state, selected = s?.selectedSubmission;
    if (!s || !selected || !isCurrent(s) || currentContext().user !== s.actor ||
        customer?.ownerId !== s.username || String(customer?.carId) !== String(s.carId) ||
        customerName(customer.name) !== selected.name || digits(customer.phone) !== selected.phone) return null;
    const listed = s.requests.find(item => item.id === selected.intakeSource.requestId);
    if (listed && (listed.revokedAt || listed.status === 'revoked')) return null;
    return structuredClone({customerSignature: selected.signature, customerSignatureSignedAt: selected.signedAt,
      intakeSource: selected.intakeSource, receiptDetails:receiptDetailsValue(selected.receiptDetails), ...jointOwnershipFields(selected)});
  }

  function signatureValue(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value) || value.version !== 1 ||
        Object.keys(value).some(key => !['version', 'strokes'].includes(key)) ||
        !Array.isArray(value.strokes) || !value.strokes.length || value.strokes.length > 24) return null;
    const points = [], strokes = [];
    for (const stroke of value.strokes) {
      if (!Array.isArray(stroke) || !stroke.length || stroke.length > 256) return null;
      const normalized = [];
      for (const point of stroke) {
        if (!Array.isArray(point) || point.length !== 2 || point.some(number => typeof number !== 'number' || !Number.isFinite(number) || number < 0 || number > 1) || points.length >= 1200) return null;
        const safe = point.map(number => Math.round(number * 10000) / 10000);
        normalized.push(safe); points.push(safe);
      }
      strokes.push(normalized);
    }
    let drawn = false;
    for (let i = 0; i < points.length && !drawn; i++) for (let j = i + 1; j < points.length; j++) {
      if (Math.hypot(points[i][0] - points[j][0], points[i][1] - points[j][1]) > 0.005) { drawn = true; break; }
    }
    return drawn ? { version: 1, strokes } : null;
  }

  function drawSignature(canvas, value, { documentInk = false } = {}) {
    const signature = signatureValue(value);
    if (!signature || !canvas?.getContext) return false;
    const context = canvas.getContext('2d');
    if (!context) return false;
    const width = canvas.width, height = canvas.height;
    context.clearRect(0, 0, width, height);
    // Keep the background transparent so the original strokes sit on the document.
    context.strokeStyle = '#233b54'; context.lineWidth = Math.max(2, width / (documentInk ? 96 : 230));
    context.lineCap = 'round'; context.lineJoin = 'round';
    for (const stroke of signature.strokes) {
      context.beginPath();
      stroke.forEach(([x, y], index) => index ? context.lineTo(x * width, y * height) : context.moveTo(x * width, y * height));
      context.stroke();
    }
    return true;
  }

  function renderSignature(s, value, signedAt) {
    if (!isCurrent(s)) return;
    s.signature.replaceChildren();
    const signature = s.signatureCleared ? null : signatureValue(value);
    s.signature.hidden = false;
    if (!signature) { s.signature.append(node('p', 'snote-sale-signature-empty', '접수된 서명이 없습니다.')); return; }
    const canvas = node('canvas', 'snote-intake-signature-canvas');
    canvas.width = 640; canvas.height = 240;
    canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', '고객 서명');
    drawSignature(canvas, signature);
    s.signature.append(canvas, node('p', 'snote-intake-meta', window.snoteCustomerSignatureCaption?.(signedAt) || '고객 서명;'));
  }

  function arrival(s, item) {
    if (!isCurrent(s)) return;
    s.manualOnly.add(submissionKey(item));
    renderSignature(s, item.submission?.signature, item.submission?.signedAt);
    message(s, '새 입력이 도착했습니다. 현재 작성 내용은 유지했습니다. 입력정보 불러오기로 확인해 주세요.');
  }

  function close() {
    ++sequence;
    if (state) {
      clearTimeout(state.timer);
      state.observer?.disconnect();
      for (const controller of state.controllers) controller.abort();
      state.controllers.clear();
      state.photoPanel?.();
      state.link = null;
      state.requests = [];
    }
    state = null;
    byId('snote-sale-receipt-details')?.remove();
    byId('snote-intake-panel')?.replaceChildren();
    const signature = byId('snote-sale-signature');
    if (signature) signature.replaceChildren(node('p', 'snote-sale-signature-empty', '접수된 서명이 없습니다.'));
  }

  function message(s, content, kind = '', notify = true, returnFocus) {
    if (!isCurrent(s)) return;
    const popup = notify && !!content && ['error', 'success'].includes(kind) && typeof window.snoteNotify === 'function';
    s.message.textContent = content;
    s.message.className = 'snote-intake-message' + (kind ? ' is-' + kind : '');
    s.message.hidden = popup;
    if (popup && notify) window.snoteNotify(content, { tone: kind, key: 'customer-intake:' + s.id, isCurrent: () => isCurrent(s), returnFocus });
  }

  const SETUP_CODES = new Set(['NOT_CONFIGURED', 'SERVICE_UNAVAILABLE', 'SETUP_REQUIRED']);
  const SETUP_LABELS = Object.freeze({
    SUPABASE_URL: '서버 연결 주소', SUPABASE_PUBLISHABLE_KEY: '서버 공개 연결 키',
    SUPABASE_SERVICE_ROLE_KEY: '서버 전용 연결 키', CUSTOMER_INTAKE_PUBLIC_ORIGIN: '운영 접속 주소',
    SOLAPI_API_KEY: '문자 API 키', SOLAPI_API_SECRET: '문자 API 비밀키',
    CUSTOMER_INTAKE_OTP_SECRET: '문자 인증용 서버 키'
  });
  function setupRay(response) {
    const value = response?.headers.get('CF-Ray') || '';
    return /^[a-f0-9]{8,32}(?:-[a-z]{3})?$/i.test(value) ? value : '';
  }
  async function setupJson(response) {
    if (!response.ok || (response.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase() !== 'application/json') throw Error();
    const length = response.headers.get('Content-Length');
    if (length !== null && (!/^\d+$/.test(length) || Number(length) > 32768)) throw Error();
    const reader = response.body?.getReader(); if (!reader) throw Error();
    const chunks = []; let size = 0, complete = false;
    try {
      while (true) {
        const value = await reader.read(); if (value.done) break;
        size += value.value.byteLength; if (size > 32768) throw Error();
        chunks.push(value.value);
      }
      const bytes = new Uint8Array(size); let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
      complete = true; return JSON.parse(new TextDecoder().decode(bytes));
    } finally { if (!complete) void reader.cancel().catch(() => {}); reader.releaseLock(); }
  }
  function setupProbe(s) {
    if (!isCurrent(s)) return Promise.resolve(null);
    if (s.setupDiagnosticsJob) return s.setupDiagnosticsJob.promise;
    const controller = new AbortController(), job = { promise: null }; let timer, response = null;
    s.setupDiagnosticsJob = job; s.controllers.add(controller);
    job.promise = (async () => {
      const unavailable = () => ({ status: response?.status || null, ray: setupRay(response), kind: 'unavailable', names: [] });
      try {
        const work = (async () => {
          response = await fetch(API, { method: 'GET', cache: 'no-store', credentials: 'same-origin', redirect: 'error', referrerPolicy: 'no-referrer', signal: controller.signal, headers: { Accept: 'application/json' } });
          if (!isCurrent(s)) return null;
          const value = await setupJson(response);
          if (!isCurrent(s)) return null;
          if (value?.service !== 'snote-customer-intake' || typeof value.configured !== 'boolean' || !Array.isArray(value.configurationIssues)) return unavailable();
          const names = [...new Set(value.configurationIssues.slice(0, 32).map(item => item?.name).filter(name => typeof name === 'string' && Object.hasOwn(SETUP_LABELS, name)))];
          return { status: response.status, ray: setupRay(response), kind: value.configured ? 'inconsistent' : 'setup', names, originMismatch: value.originMatches === false };
        })().catch(unavailable);
        const deadline = new Promise(resolve => { timer = setTimeout(() => { controller.abort(); resolve(unavailable()); }, 5000); });
        const result = await Promise.race([work, deadline]);
        return isCurrent(s) ? result : null;
      } finally {
        clearTimeout(timer); controller.abort(); s.controllers.delete(controller);
        if (s.setupDiagnosticsJob === job) s.setupDiagnosticsJob = null;
      }
    })();
    return job.promise;
  }
  function setupDetail(info, response, code) {
    const version = document.documentElement.getAttribute('data-snote-release') || '';
    const release = version.length <= 32 && /^\d+\.\d+(?:\.\d+)?$/.test(version) ? 'v' + version : '확인 불가';
    const parts = ['접속 주소: ' + location.origin, '화면 버전: ' + release, '문자 요청: HTTP ' + response.status + (SETUP_CODES.has(code) ? ' (' + code + ')' : ''),
      '설정 진단: ' + (info?.status ? 'HTTP ' + info.status : '응답 없음')];
    if (info?.kind === 'setup') {
      parts.push(info.names.length ? '확인할 서버 설정: ' + info.names.map(name => SETUP_LABELS[name] + '(' + name + ')').join(', ') : '서버 설정 오류이며 세부 항목은 확인하지 못했습니다.');
    } else if (info?.kind === 'inconsistent') parts.push('진단 시점에는 설정이 확인됐으나 원래 요청은 실패했습니다. 발송 성공을 확인한 상태가 아닙니다.');
    else parts.push('설정 진단을 불러오지 못했습니다. IP나 컴퓨터 차단 여부는 확인되지 않았습니다.');
    if (info?.originMismatch) parts.push('운영 접속 주소 설정이 현재 주소와 일치하지 않습니다.');
    const ray = setupRay(response); if (ray) parts.push('문자 요청 ID: ' + ray);
    if (info?.ray) parts.push('진단 요청 ID: ' + info.ray);
    return '\n' + parts.join(' · ');
  }

  const DELIVERY_FAILURE_MESSAGES = Object.freeze({
    balance: '문자 서비스 잔액이 부족합니다. 운영자 화면에서 충전 상태를 확인해 주세요.',
    'sender-unregistered': '문자 서비스의 발신번호 등록·승인 상태를 확인해 주세요.',
    'sender-blocked': '문자 서비스에서 발신번호 사용이 차단됐습니다. 운영자가 발신번호 상태를 확인해 주세요.',
    recipient: '고객 휴대전화 번호와 이용 상태를 확인해 주세요.',
    message: '문자 내용 또는 형식이 서비스 기준에 맞지 않습니다. 운영자에게 제공사 코드를 알려주세요.',
    credentials: '문자 서비스 API 인증 또는 발송 권한을 확인해 주세요.',
    'rate-limited': '문자 서비스 요청이 일시적으로 제한됐습니다. 잠시 후 접수 상태를 확인해 주세요.',
    'provider-rejected': '문자 서비스가 접수를 거절했습니다. 운영자 화면의 문자메세지 서비스에서 연결 상태를 확인해 주세요.'
  });
  function deliveryFailureText(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 2 ||
      !Object.hasOwn(value, 'reason') || !Object.hasOwn(value, 'providerCode') || typeof value.reason !== 'string' ||
      !Object.hasOwn(DELIVERY_FAILURE_MESSAGES, value.reason) || !(value.providerCode === null ||
        typeof value.providerCode === 'string' && /^[123]\d{3}$/.test(value.providerCode) && !['2000', '3000'].includes(value.providerCode))) return '';
    return DELIVERY_FAILURE_MESSAGES[value.reason] + (value.providerCode ? ' (제공사 코드 ' + value.providerCode + ')' : '');
  }

  function failure(error, action) {
    if (error?.code === 'ORIGIN_NOT_ALLOWED')
      return '접속 주소와 고객 입력 서비스의 운영 주소가 일치하지 않습니다. 접속 주소 설정을 확인해 주세요.';
    if (error?.status === 401 || ['UNAUTHORIZED', 'AUTH_REQUIRED', 'INVALID_JWT'].includes(error?.code))
      return '로그인이 만료되었습니다. 다시 로그인한 뒤 이용해 주세요.';
    if (error?.code === 'RRN_SETUP_REQUIRED')
      return '주민번호 보관 설정을 확인해 주세요. 기존 판매 입력은 변경하지 않았습니다. 관리자 설정 후 다시 불러와 주세요.';
    if (error?.code === 'RRN_NOT_AVAILABLE')
      return '주민번호를 불러올 수 없습니다. 기존 판매 입력은 변경하지 않았습니다. 요청 상태와 이용 권한을 확인한 뒤 다시 시도해 주세요.';
    if (error?.code === 'DB_SETUP_REQUIRED')
      return '고객 입력용 DB 설정을 확인해 주세요. Supabase에서 고객 접수·인증 SQL 전체를 적용한 뒤 새로고침해 주세요.';
    if (error?.code === 'SERVER_SETUP_REQUIRED')
      return '서버의 Supabase 연결 설정을 확인해 주세요. Cloudflare 운영 환경의 서버 키를 확인하고 재배포한 뒤 새로고침해 주세요.';
    if (SETUP_CODES.has(error?.code))
      return '문자 발송 설정 확인이 필요합니다. 전화번호는 미리 입력할 수 있습니다. Cloudflare 운영 환경 설정을 저장·재배포한 뒤 새로고침해 주세요.' + (error.setupDetail || '');
    if (error?.code === 'SMS_SEND_UNKNOWN')
      return '문자 접수 여부를 확인하지 못했습니다. 다시 보내기 전에 요청 상태와 고객 수신 여부를 확인해 주세요.';
    if (error?.status === 503)
      return '고객 입력 서비스에 일시적으로 연결할 수 없습니다. 입력한 번호는 유지됩니다. 잠시 후 새로고침해 주세요.';
    if (error?.code === 'FORBIDDEN') return '고객 입력 권한을 확인하지 못했습니다. 차량 저장 상태와 이용 권한을 확인한 뒤 다시 확인해 주세요.';
    if (error?.code === 'RATE_LIMITED') {
      const seconds = Number(error.retryAfter);
      return Number.isFinite(seconds) && seconds > 0
        ? Math.ceil(seconds) + '초 후 다시 시도해 주세요.' : '요청이 많습니다. 잠시 후 다시 시도해 주세요.';
    }
    if (error?.code === 'VALIDATION_ERROR') return '전화번호와 차량 상태를 확인해 주세요.';
    if (['REVOKED', 'EXPIRED', 'ALREADY_SUBMITTED'].includes(error?.code))
      return '요청 상태가 변경되었습니다. 새로고침으로 확인해 주세요.';
    if (action === 'read-rrn')
      return '고객 입력정보를 불러오지 못했습니다. 기존 판매 입력은 변경하지 않았습니다. 연결 상태를 확인한 뒤 다시 시도해 주세요.';
    if (action === 'create') {
      const status = Number.isInteger(error?.status) && error.status >= 100 && error.status <= 599 ? 'HTTP ' + error.status : error?.name === 'AbortError' ? '요청 시간 초과' : '';
      return '문자 요청 결과를 확인하지 못했습니다. 다시 보내기 전에 새로고침으로 요청 상태를 확인해 주세요.' + (status ? ' [확인 코드: ' + status + ']' : '');
    }
    if (action === 'revoke') return '취소 결과를 확인하지 못했습니다. 새로고침으로 요청 상태를 확인해 주세요.';
    return '요청 내역을 불러오지 못했습니다. 연결 상태를 확인하고 새로고침해 주세요.';
  }

  async function request(s, action, fields) {
    if (!isCurrent(s)) throw { code: 'STALE' };
    const token = await s.cloud.getAccessToken();
    if (!isCurrent(s)) throw { code: 'STALE' };
    if (!token) throw { status: 401 };
    const controller = new AbortController();
    s.controllers.add(controller);
    const timeout = setTimeout(() => controller.abort(), action === 'create' ? 45000 : 20000);
    try {
      const response = await fetch(API, {
        method: 'POST', cache: 'no-store', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ action, ...fields }), signal: controller.signal,
        referrerPolicy: 'no-referrer'
      });
      let result;
      try { result = await response.json(); } catch (_) { result = null; }
      if (!isCurrent(s)) throw { code: 'STALE' };
      if (!response.ok || result?.ok !== true) {
        const error = { status: response.status, code: text(result?.code), retryAfter: result?.retryAfter };
        if (response.status === 503 && SETUP_CODES.has(error.code)) {
          const info = await setupProbe(s); if (!isCurrent(s)) throw { code: 'STALE' };
          error.setupDetail = setupDetail(info, response, error.code);
        }
        throw error;
      }
      return result;
    } finally {
      clearTimeout(timeout);
      s.controllers.delete(controller);
    }
  }

  function controls(s) {
    if (!isCurrent(s)) return;
    s.create.disabled = s.busy || s.reading || s.blocked || !s.canCreate;
    s.phone.disabled = s.busy || !s.canCreate;
    s.copy.disabled = s.busy || !s.link;
    s.retry.hidden = !s.listError && !s.blocked;
    s.retry.disabled = s.busy || s.reading;
    s.create.textContent = s.busy ? '처리 중…' : '입력 링크 문자 보내기';
    rememberFocus(s);
    for (const item of s.list.querySelectorAll('button')) item.disabled = s.busy || s.reading;
    restoreFocus(s);
  }

  // A row button loses focus when it is disabled during a read or replaced by a redraw.
  function rememberFocus(s) {
    const had=document.activeElement;
    if (!had || !s.list?.contains(had) || had.tagName!=='BUTTON') return;
    s.restoreFocus={id:had.closest('[data-request-id]')?.dataset.requestId||'',label:had.textContent};
  }

  // Put keyboard focus back once the redrawn row's button can take it, unless the user moved on.
  function restoreFocus(s) {
    const want=s.restoreFocus;
    if (!want || s.busy || s.reading || s.photoPanel) return;
    const here=document.activeElement;
    if (here && here!==document.body && here!==want.hold && !s.list.contains(here)) { s.restoreFocus=null; return; }
    const row=[...s.list.querySelectorAll('[data-request-id]')].find(r=>r.dataset.requestId===want.id);
    const target=row && ([...row.querySelectorAll('button')].find(b=>b.textContent===want.label)||row.querySelector('button'));
    if (!target || target.disabled) return;
    s.restoreFocus=null;
    target.focus({preventScroll:true});
  }

  function timestamp(value) {
    const date = new Date(value);
    return value && Number.isFinite(date.getTime())
      ? new Intl.DateTimeFormat('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(date) : '';
  }

  function requestStatus(item) {
    if (item.revokedAt || item.status === 'revoked') return ['취소됨', 'muted'];
    if (item.submittedAt || item.status === 'submitted') return ['입력 완료', 'success'];
    if (item.status === 'expired' || (item.expiresAt && new Date(item.expiresAt).getTime() <= Date.now())) return ['만료됨', 'muted'];
    return ['고객 입력 대기', 'pending'];
  }

  function deliveryLabel(status) {
    if (status === 'sent') return '문자 접수';
    if (status === 'failed') return '문자 접수 실패';
    if (status === 'unknown') return '문자 접수 확인 필요';
    return '문자 접수 대기';
  }

  // Never preload an ID image during polling. Recheck the owner for every view.
  const photoNames = Object.freeze({owner:'차주 신분증', joint:'공동명의자 신분증', business:'사업자등록증', family:'주민등록등본 또는 가족관계증명서'});
  const photoNotes = Object.freeze({owner:'차주 제출 · 휴대전화 인증은 실명 확인이 아닙니다', joint:'차주가 제공 허락 확인 · 공동명의자 본인 인증·서명 없음', business:'세금계산서 발급용', family:'다자녀 혜택 확인용'});
  const inPhotoWindow = item => !!item.submittedAt && !item.revokedAt && item.status==='submitted' &&
    Date.parse(item.submittedAt) + 30 * 86400000 > Date.now();
  const svg = (paths) => { const box=document.createElementNS('http://www.w3.org/2000/svg','svg'); box.setAttribute('viewBox','0 0 24 24'); box.setAttribute('aria-hidden','true'); box.setAttribute('focusable','false'); box.innerHTML=paths; return box; };
  const DOC_ICON = '<rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="9" cy="11" r="2.2"/><path d="M5.8 16.2c.7-1.6 1.9-2.4 3.2-2.4s2.5.8 3.2 2.4M14.5 10h4M14.5 13.5h3"/>';
  const BIZ_ICON = '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 11h6M9 14.5h6M9 18h4"/>';
  async function showDocuments(s,item,opener) {
    if (!isCurrent(s) || s.photoPanel || !inPhotoWindow(item)) return;
    // A sheet inside the page (not a top-layer <dialog>) so the shared image viewer can open above it.
    const panel=node('div','snote-id-panel sale-doc-sheet');
    panel.setAttribute('role','dialog'); panel.setAttribute('aria-modal','true'); panel.setAttribute('aria-labelledby','sale-doc-title');
    const card=node('div','sale-doc-card'), timerBar=node('div','sale-doc-timer');
    const top=node('div','sale-doc-top'), title=node('h3','','이미지 보기'); title.id='sale-doc-title';
    const closeButton=node('button','sale-doc-close'); closeButton.type='button'; closeButton.setAttribute('aria-label','이미지 보기 닫기'); closeButton.textContent='×';
    const note=node('p','sale-doc-note','담당자 전용 · 접수 후 30일까지 열람 · 90초 뒤 자동으로 닫힙니다');
    const status=node('p','sale-doc-status','첨부 목록 확인 중…'), choices=node('ul','snote-id-actions sale-doc-list');
    choices.setAttribute('aria-label','첨부 이미지');
    let viewing=false;
    const deadline=Date.now()+90000;
    const viewer=()=>window.SnoteVehicleImageViewer;
    const closePanel=()=>{
      if (s.photoPanel!==closePanel) return;
      s.photoPanel=null;
      clearTimeout(timer); clearInterval(guard);
      window.removeEventListener('pagehide',closePanel);
      document.removeEventListener('visibilitychange',onVisibility);
      window.removeEventListener('keydown',onKey,true);
      if (viewing && viewer()?.active()) {
        window.closeZoom?.({restoreFocus:false});
        if (viewer()?.active()) viewer().close({restoreFocus:false});
      }
      viewing=false;
      image.removeAttribute('src'); image.hidden=true; viewport.hidden=true;
      panel.remove();
      // The 10-second refresh redraws the rows; return to this request's new button, else to the header.
      const target=[opener,...document.querySelectorAll('#snote-intake-panel .sale-doc-open')].find(b=>b?.isConnected&&!b.disabled&&b.getClientRects().length&&(b===opener||b.dataset.requestId===String(item.id)))||byId('snote214-save-customer');
      if (byId('zc72-sale-modal')?.hidden===false) {
        if (target?.isConnected && !target.disabled && target!==byId('snote214-save-customer')) target.focus({preventScroll:true});
        else { const hold=target?.isConnected&&!target.disabled?target:null; s.restoreFocus={id:String(item.id),label:'이미지 보기',hold}; restoreFocus(s); if(s.restoreFocus&&hold)hold.focus({preventScroll:true}); }
      }
    };
    const onVisibility=()=>{ if(document.hidden)closePanel(); };
    const active=()=>s.photoPanel===closePanel && isCurrent(s) && currentContext().user===s.actor &&
      !document.hidden && Date.now()<deadline && panel.isConnected &&
      s.requests.some(r=>r.id===item.id && r.submittedAt===item.submittedAt && inPhotoWindow(r));
    const onKey=event=>{
      if (s.photoPanel!==closePanel || viewer()?.active()) return;
      // Window capture runs before the page's own Escape handlers (sale popup, vehicle drawer).
      if (event.key==='Escape') { event.preventDefault(); event.stopImmediatePropagation(); closePanel(); return; }
      if (event.key!=='Tab') return;
      const focusable=[...panel.querySelectorAll('button:not([disabled])')];
      if (!focusable.length) return;
      const first=focusable[0], last=focusable[focusable.length-1];
      if (!panel.contains(document.activeElement)) { event.preventDefault(); first.focus(); }
      else if (event.shiftKey && document.activeElement===first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement===last) { event.preventDefault(); first.focus(); }
    };
    const timer=setTimeout(closePanel,90000), guard=setInterval(()=>{ if(!active())closePanel(); },400);
    s.photoPanel=closePanel;
    closeButton.addEventListener('click',closePanel);
    panel.addEventListener('click',event=>{ if(event.target===panel)closePanel(); });
    status.setAttribute('role','status'); status.setAttribute('aria-live','polite');
    // Fallback only when the shared viewer is not on this page.
    const image=node('img','snote-id-preview'); image.hidden=true;
    const viewport=node('div','sale-doc-viewport'); viewport.hidden=true; viewport.append(image);
    top.append(title,closeButton);
    card.append(timerBar,top,note,status,choices,viewport);
    panel.append(card);
    window.addEventListener('pagehide',closePanel);
    document.addEventListener('visibilitychange',onVisibility);
    window.addEventListener('keydown',onKey,true);
    (byId('zc72-sale-modal')||document.body).append(panel);
    closeButton.focus({preventScroll:true});
    try {
      const {slots}=await request(s,'read-photo',{id:item.id,slot:'list'});
      if(!active())return closePanel();
      const known=slots.filter(slot=>Object.hasOwn(photoNames,slot));
      status.textContent=known.length?'볼 이미지를 눌러 주세요.':'첨부된 이미지가 없습니다.';
      status.classList.toggle('is-empty',!known.length);
      for (const slot of known) {
        const label=photoNames[slot], row=node('li','sale-doc-row');
        const open=node('button','snote-intake-button sale-doc-item'); open.type='button'; open.dataset.slot=slot; open.setAttribute('aria-label',label+' 크게 보기');
        const icon=node('span','sale-doc-icon'); icon.append(svg(slot==='business'||slot==='family'?BIZ_ICON:DOC_ICON));
        const words=node('span','sale-doc-words'); words.append(node('strong','',label),node('small','',photoNotes[slot]));
        const chevron=node('span','sale-doc-chevron'); chevron.setAttribute('aria-hidden','true'); chevron.textContent='›';
        open.append(icon,words,chevron); row.append(open); choices.append(row);
        open.addEventListener('click',async()=>{
          if(!active())return closePanel();
          const buttons=[...choices.querySelectorAll('button')];
          buttons.forEach(b=>{b.disabled=true;b.removeAttribute('aria-current');});
          open.setAttribute('aria-busy','true'); status.textContent=label+' 불러오는 중…';
          try {
            const {jpeg}=await request(s,'read-photo',{id:item.id,slot});
            if(!active())return closePanel();
            const src='data:image/jpeg;base64,'+jpeg;
            open.setAttribute('aria-current','true');
            status.textContent=label+' · '+photoNotes[slot];
            if (viewer()) {
              viewing=true;
              const shown=await viewer().open({src,origin:open,isCurrent:()=>viewing&&active(),printable:true,printKind:'intake',alt:label});
              if(!shown&&active())status.textContent='이미지를 열 수 없습니다. 다시 눌러 주세요.';
            } else {
              image.alt=label; image.src=src; await image.decode();
              if(!active())return closePanel();
              image.hidden=false; viewport.hidden=false; viewport.scrollTo(0,0);
            }
          } catch { if(active())status.textContent='이미지를 열 수 없습니다. 권한과 접수일을 확인해 주세요.'; }
          finally { open.removeAttribute('aria-busy'); if(active())buttons.forEach(b=>b.disabled=false); }
        });
      }
      choices.querySelector('button')?.focus({preventScroll:true});
    } catch {
      if(!active())return closePanel();
      status.textContent='첨부를 조회할 수 없습니다. 담당자 권한과 30일 열람 기간을 확인해 주세요.';
    }
  }

  function renderRequests(s) {
    if (!isCurrent(s)) return;
    rememberFocus(s);
    s.list.replaceChildren();
    const active=s.requests.find(item=>!item.revokedAt&&item.status!=='revoked');
    const [caption,tone]=active?requestStatus(active):[s.loaded?'발송 전':'확인 중','muted'];
    s.indicator.textContent=caption;
    s.indicator.className='snote-intake-badge is-'+tone;
    if (!s.requests.length) {
      s.list.append(node('p', 'snote-intake-empty', s.loaded ? '고객이 제출하면 입력 정보가 여기에 표시됩니다.' : '요청 내역을 아직 확인하지 못했습니다.'));
      return;
    }
    for (const item of s.requests.slice(0, 5)) {
      const [label, tone] = requestStatus(item);
      const row = node('li', 'snote-intake-request');
      row.dataset.requestId = String(item.id);
      const summary = node('div', 'snote-intake-summary');
      const heading = node('div', 'snote-intake-request-heading');
      heading.append(node('strong', '', phoneFormat(text(item.phone)) || '연락처 확인 필요'), node('span', 'snote-intake-badge is-' + tone, label));
      summary.append(heading);
      const detail = [item.submittedAt ? '접수 '+timestamp(item.submittedAt) : deliveryLabel(item.deliveryStatus)];
      const expiry = timestamp(item.expiresAt);
      if (expiry && !item.submittedAt) detail.push('만료 ' + expiry);
      summary.append(node('p', 'snote-intake-meta', detail.join(' · ')));
      row.append(summary);
      const actions = node('div', 'snote-intake-row-actions');
      if (inPhotoWindow(item)) {
        const view=button('이미지 보기','snote-intake-button sale-doc-open',()=>showDocuments(s,item,view));view.dataset.requestId=String(item.id);actions.append(view);
      } else if (item.submittedAt && !item.revokedAt && item.status==='submitted') {
        summary.append(node('small','snote-intake-meta','이미지 열람 기간(30일) 만료'));
      }
      if (item.submission && (item.submittedAt || item.status === 'submitted')) {
        actions.append(button('입력정보 불러오기', 'snote-intake-button is-load', () => loadSubmission(s, item)));
      }
      if (!item.revokedAt && item.status !== 'revoked' && label !== '만료됨') {
        actions.append(button('요청 취소', 'snote-intake-button is-quiet', () => revoke(s, item)));
      }
      if (actions.childElementCount) row.append(actions);
      s.list.append(row);
    }
    controls(s);
  }

  function schedule(s) {
    clearTimeout(s.timer);
    if (!isCurrent(s) || document.hidden || s.blocked || s.listError) return;
    s.timer = setTimeout(() => refresh(s, false), 10000);
  }

  async function refresh(s, manual) {
    if (!isCurrent(s) || document.hidden || s.reading || s.busy || window.SnoteMessages?.active()) { schedule(s); return false; }
    if (!manual && (s.blocked || s.listError)) return false;
    s.reading = true;
    controls(s);
    if (manual) message(s, '요청 내역을 확인하는 중입니다.');
    let candidate = null, loaded = false;
    try {
      const result = await request(s, 'list', { carId: s.carId });
      if (!isCurrent(s)) return;
      if (!Array.isArray(result.requests)) throw {};
      s.requests = result.requests.filter(item => item && typeof item.id === 'string');
      const wasBlocked = s.blocked;
      s.blocked = false;
      s.listError = '';
      s.loaded = true;
      loaded = true;
      if (s.link && !s.requests.some(item => item.id === s.link.id && !item.revokedAt &&
          item.status !== 'revoked' && item.status !== 'expired' &&
          !(item.expiresAt && new Date(item.expiresAt).getTime() <= Date.now()))) s.link = null;
      renderRequests(s);
      if (manual || wasBlocked) message(s, '요청 내역을 확인했습니다.');
      candidate = s.requests.filter(item => item.submission && (item.submittedAt || item.status === 'submitted') && !item.revokedAt && item.status !== 'revoked')
        .sort((a, b) => (new Date(b.submittedAt).getTime() || 0) - (new Date(a.submittedAt).getTime() || 0))[0] || null;
    } catch (error) {
      if (!isCurrent(s)) return;
      s.blocked = [401, 503].includes(error?.status);
      const content = failure(error, 'list');
      s.loaded = false;
      if ([401, 403].includes(error?.status)) { s.requests = []; s.link = null; renderRequests(s); }
      s.listError = content;
      message(s, content, 'error', false);
    } finally {
      if (isCurrent(s)) { s.reading = false; controls(s); schedule(s); }
    }
    if (candidate && isCurrent(s) && !s.applied.has(submissionKey(candidate)) && !s.appliedIds.has(candidate.id)) {
      if (s.manualOnly.has(submissionKey(candidate)) || formValues() !== s.baseline || s.unsavedImport ||
          (typeof zc72SaleLoading !== 'undefined' && zc72SaleLoading)) arrival(s, candidate);
      else await loadSubmission(s, candidate, { automatic: true });
    }
    return loaded && isCurrent(s);
  }

  async function retry(s) {
    if (!isCurrent(s) || s.busy || s.reading) return false;
    s.busy = true;
    clearTimeout(s.timer);
    controls(s);
    message(s, '차량 저장 상태와 고객 입력 권한을 다시 확인하고 있습니다.');
    let synced = false;
    try {
      const saved = await s.cloud.flush();
      if (!isCurrent(s)) return false;
      if (saved?.ok !== true || s.cloud.conflict) throw {};
      synced = true;
    } catch (_) {
      if (isCurrent(s)) {
        s.listError = '차량의 서버 저장 상태를 확인하지 못했습니다. 저장 상태를 확인한 뒤 다시 확인해 주세요.';
        message(s, s.listError, 'error', false);
      }
    } finally {
      if (isCurrent(s)) { s.busy = false; controls(s); }
    }
    return synced && isCurrent(s) ? refresh(s, true) : false;
  }

  async function create(s) {
    if (!isCurrent(s) || s.busy || s.reading || s.blocked || !s.canCreate) return;
    const phone = digits(s.phone.value);
    if (!/^(?:010\d{8}|01[16789]\d{7,8})$/.test(phone)) {
      message(s, '문자를 받을 휴대전화 번호를 확인해 주세요.', 'error', true, s.phone);
      s.phone.focus();
      return;
    }
    // A failed background read may race the vehicle's server acknowledgement.
    // Retry the scoped read after saving; never send while its permission is unknown.
    if ((!s.loaded || s.listError) && (!await retry(s) || !isCurrent(s) || digits(s.phone.value) !== phone)) return;
    const pending = () => JSON.stringify(s.requests.filter(item => requestStatus(item)[1] === 'pending').map(item => [item.id, item.status, item.expiresAt, item.revokedAt]));
    const previous = pending();
    const valid = () => isCurrent(s) && !s.busy && !s.reading && !s.blocked && s.canCreate &&
      currentContext().car?.status !== '판매완료' && digits(s.phone.value) === phone && pending() === previous;
    if (s.requests.some(item => requestStatus(item)[1] === 'pending') &&
        (!await window.snoteConfirm?.('새 링크를 보내면 이전에 보낸 입력 대기 링크는 취소됩니다. 새로 보내시겠습니까?', { isCurrent: valid }) || !valid())) return;
    if (!valid()) return;
    s.busy = true;
    clearTimeout(s.timer);
    controls(s);
    message(s, '차량 정보를 저장한 뒤 문자 요청을 접수합니다.');
    let sent = false;
    try {
      const saved = await s.cloud.flush();
      if (!isCurrent(s)) return;
      if (saved?.ok !== true || s.cloud.conflict) {
        message(s, '차량 정보가 아직 서버에 저장되지 않았습니다. 저장 상태를 확인한 뒤 다시 시도해 주세요.', 'error');
        return;
      }
      const context = currentContext();
      if (!context.car || context.car.ownerId !== s.username || context.car.status === '판매완료') {
        message(s, '차량 상태가 변경되었습니다. 판매 창을 다시 열어 주세요.', 'error');
        return;
      }
      // A lost create response may already have invalidated the previous invitation.
      s.link = null;
      sent = true;
      const result = await request(s, 'create', { carId: s.carId, phone });
      if (!isCurrent(s)) return;
      const item = result.request;
      if (!item || typeof item.id !== 'string') throw {};
      // A raw invitation link is retained only for this open modal, never in DOM or storage.
      s.link = safeLink(result.link) ? { id: item.id, value: result.link } : null;
      s.requests = [{ ...item, phone, status: 'pending' }, ...s.requests.filter(row => row.id !== item.id)
        .map(row => requestStatus(row)[1] === 'pending' ? { ...row, status: 'revoked' } : row)].slice(0, 5);
      renderRequests(s);
      const copyNotice = s.link ? '' : ' 링크 복사는 서비스 주소 설정을 확인한 뒤 이용해 주세요.';
      if (item.deliveryStatus === 'sent') message(s, '문자 접수가 완료되었습니다. 실제 수신 여부는 고객에게 확인해 주세요.' + copyNotice, 'success');
      else if (item.deliveryStatus === 'failed') { const detail = deliveryFailureText(result.deliveryFailure); message(s, '입력 링크는 생성됐지만 문자 접수에 실패했습니다.' + (detail ? ' ' + detail : '') + (s.link ? ' 링크 복사로 전달할 수 있습니다.' : copyNotice), 'error'); }
      else message(s, '입력 링크는 생성됐지만 문자 접수 여부는 확인되지 않았습니다. 중복 발송 전에 고객 수신 여부를 확인해 주세요.' + copyNotice, 'error');
    } catch (error) {
      if (isCurrent(s)) {
        if (['DB_SETUP_REQUIRED', 'SERVER_SETUP_REQUIRED', 'SERVICE_UNAVAILABLE', 'NOT_CONFIGURED', 'SETUP_REQUIRED'].includes(error?.code)) s.blocked = true;
        message(s, sent ? failure(error, 'create') : '차량 정보를 저장하지 못했습니다. 저장 상태를 확인한 뒤 다시 시도해 주세요.', 'error');
      }
    } finally {
      if (isCurrent(s)) { s.busy = false; controls(s); schedule(s); }
    }
  }

  function safeLink(value) {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && !url.username && !url.password && url.origin === window.location.origin &&
        url.pathname === '/customer.html' && !url.search && /^#[a-f0-9]{64}$/.test(url.hash);
    } catch (_) { return false; }
  }

  async function copy(s) {
    if (!isCurrent(s) || !s.link || s.busy) return;
    const value = s.link.value;
    try {
      await navigator.clipboard.writeText(value);
      if (isCurrent(s) && s.link?.value === value) message(s, '입력 링크를 복사했습니다.', 'success');
    } catch (_) {
      message(s, '링크를 복사하지 못했습니다. 브라우저의 클립보드 권한을 확인해 주세요.', 'error');
    }
  }

  async function revoke(s, item) {
    if (!isCurrent(s) || s.busy || s.reading || item.revokedAt || item.status === 'revoked') return;
    const signature = submissionKey(item), status = item.status;
    const valid = () => isCurrent(s) && !s.busy && !s.reading && s.requests.includes(item) &&
      submissionKey(item) === signature && item.status === status && !item.revokedAt;
    if (!valid() || !await window.snoteConfirm?.('이 고객 입력 요청을 취소하시겠습니까? 제출된 기록은 보관 기간 동안 유지됩니다.', { isCurrent: valid, danger: true }) || !valid()) return;
    s.busy = true;
    clearTimeout(s.timer);
    controls(s);
    try {
      await request(s, 'revoke', { id: item.id });
      if (!isCurrent(s)) return;
      item.revokedAt = new Date().toISOString();
      item.status = 'revoked';
      if (s.link?.id === item.id) s.link = null;
      renderRequests(s);
      message(s, '고객 입력 요청을 취소했습니다.', 'success');
    } catch (error) {
      if (isCurrent(s)) message(s, failure(error, 'revoke'), 'error');
    } finally {
      if (isCurrent(s)) { s.busy = false; controls(s); schedule(s); }
    }
  }

  async function loadSubmission(s, item, options = {}) {
    const automatic = options.automatic === true;
    if (!isCurrent(s) || s.busy || s.reading || !item.submission || typeof zc74LoadCustomer !== 'function') return;
    if (typeof zc72SaleLoading !== 'undefined' && zc72SaleLoading) {
      if (automatic) arrival(s, item); else message(s, '고객정보 저장이 끝난 뒤 입력정보를 불러와 주세요.', 'error');
      return;
    }
    const readRrn = item.hasRrn === true;
    const before = formValues();
    if (automatic && (before !== s.baseline || s.unsavedImport)) { arrival(s, item); return; }
    const existingRrn = Boolean(byId('zc72-rrn')?.value), signature = submissionKey(item), source = item.submission;
    const captured = currentContext(), resetEpoch = s.customerResetEpoch;
    const available = () => {
      const context = currentContext();
      return isCurrent(s) && context.user === captured.user && context.car === captured.car && context.cloud === captured.cloud &&
        s.customerResetEpoch === resetEpoch && s.requests.includes(item) && item.submission === source &&
        submissionKey(item) === signature && !(typeof zc72SaleLoading !== 'undefined' && zc72SaleLoading);
    };
    const unchanged = () => available() && !s.busy && !s.reading && formValues() === before;
    if (!automatic && readRrn && existingRrn) {
      if (!await window.snoteConfirm?.('판매 정보와 현재 입력된 주민번호를 고객이 제출한 정보로 바꾸시겠습니까?', { isCurrent: unchanged }) || !unchanged()) return;
    } else if (!automatic && before !== s.baseline) {
      if (!await window.snoteConfirm?.(readRrn
        ? '판매 정보에 수정한 내용이 있습니다. 고객이 제출한 정보로 바꾸고 주민번호를 불러오시겠습니까?'
        : '판매 정보에 수정한 내용이 있습니다. 고객이 제출한 입력정보로 바꾸시겠습니까? 주민번호는 유지됩니다.', { isCurrent: unchanged }) || !unchanged()) return;
    }
    if (!unchanged()) return;
    s.busy = true;
    clearTimeout(s.timer);
    controls(s);
    let rrn = '';
    try {
      if (readRrn) {
        message(s, '고객 입력정보를 불러오는 중입니다.');
        const result = await request(s, 'read-rrn', { id: item.id });
        if (!isCurrent(s)) return;
        if (typeof result.rrn !== 'string' || !/^\d{13}$/.test(result.rrn)) throw { code: 'RRN_NOT_AVAILABLE' };
        rrn = result.rrn;
        if (typeof zc72SaleLoading !== 'undefined' && zc72SaleLoading) {
          if (automatic) arrival(s, item); else message(s, '고객정보 저장이 시작되어 불러오기를 중단했습니다. 저장이 끝난 뒤 다시 불러와 주세요.', 'error');
          return;
        }
        if (formValues() !== before) {
          if (automatic) { arrival(s, item); return; }
          const latest = formValues();
          const stillLatest = () => available() && s.busy && !s.reading && formValues() === latest;
          if (!await window.snoteConfirm?.('불러오는 동안 판매 정보가 수정되었습니다. 최신 수정 내용과 주민번호를 고객이 제출한 정보로 바꾸시겠습니까?', { isCurrent: stillLatest }) || !stillLatest()) return;
        }
      }
      if (!available()) return;
      const values = {};
      for (const field of ['name', 'addressBase', 'addressDetail', 'mailingBase', 'mailingDetail', 'refundBank', 'refundAccount', 'refundHolder']) values[field] = text(source[field]);
      values.sameAddress = source.sameAddress === true;
      values.receiptDetails = receiptDetailsValue(source.receiptDetails);
      values.phone = phoneFormat(text(source.phone) || text(item.phone));
      const bank = byId('zc74-refund-bank');
      if (bank && values.refundBank && values.refundBank.length <= 35 &&
          !Array.from(bank.options).some(option => option.value === values.refundBank)) {
        const option = node('option', '', values.refundBank);
        option.value = values.refundBank;
        bank.append(option);
      }
      // The general customer mapper never receives a resident number.
      // A new import must not retain an earlier request's signature while its
      // canonical version is checked asynchronously, even for the same name.
      s.selectedSubmission = null;
      renderSignature(s, null);
      zc74LoadCustomer(values);
      renderReceiptDetails(s,values.receiptDetails);
      for (const id of FIELDS.filter(id => id !== 'zc72-rrn')) byId(id)?.dispatchEvent(new Event('input', { bubbles: true }));
      if (readRrn && byId('zc72-rrn')) {
        const field = byId('zc72-rrn');
        field.value = typeof zc72RrnDisplay === 'function' ? zc72RrnDisplay(rrn) : rrn.slice(0, 6) + '-' + rrn.slice(6);
        field.dispatchEvent(new Event('input', { bubbles: true }));
        field.dispatchEvent(new Event('change', { bubbles: true }));
      }
      const imported = formValues();
      const importedCurrent = () => available() && s.busy && !s.reading && formValues() === imported;
      if (!importedCurrent()) return;
      if (item.canonicalApplied === true && typeof window.snoteIntakeAdoptCustomerVersion === 'function') {
        let adopted = false;
        try { adopted = await window.snoteIntakeAdoptCustomerVersion({ car: captured.car, requestId: item.id, isCurrent: importedCurrent }); }
        catch (_) { /* A failed authoritative read cannot unlock an old draft. */ }
        if (!importedCurrent() || adopted !== true) {
          if (isCurrent(s)) {
            s.manualOnly.add(signature); s.unsavedImport = true;
            message(s, '서버의 최신 고객 입력 상태를 확인하지 못했습니다. 현재 입력을 확인한 뒤 입력정보를 다시 불러와 주세요.', 'error', !automatic);
          }
          return;
        }
      }
      // Existing sale actions save customer records; this action only fills the current form.
      s.baseline = imported;
      s.applied.add(submissionKey(item)); s.appliedIds.add(item.id);
      s.unsavedImport = item.canonicalApplied !== true;
      s.signatureCleared = false;
      s.selectedSubmission = item.submittedAt && !item.revokedAt && item.status === 'submitted' ? {
        name: customerName(source.name), phone: digits(source.phone || item.phone),
        signature: signatureValue(source.signature), signedAt: source.signedAt || item.submittedAt,
        intakeSource: {requestId: item.id, submittedAt: item.submittedAt}, receiptDetails:receiptDetailsValue(source.receiptDetails), ...jointOwnershipFields(source)
      } : null;
      renderSignature(s, item.submission?.signature, item.submission?.signedAt);
      if (automatic && item.canonicalApplied === true) delete byId('zc72-sale-modal').dataset.snoteHistoryDirty;
      message(s, automatic ? '고객이 제출한 정보를 판매 입력칸에 자동으로 채웠습니다.' : '판매 입력칸에 불러왔습니다. 내용을 확인한 뒤 고객정보 저장 또는 기존 문서 절차로 저장해 주세요.', 'success');
    } catch (error) {
      if (isCurrent(s)) { if (automatic) s.manualOnly.add(submissionKey(item)); message(s, failure(error, 'read-rrn'), 'error', !automatic); }
    } finally {
      rrn = '';
      if (isCurrent(s)) { s.busy = false; controls(s); schedule(s); }
    }
  }

  function unavailable(panel, content) {
    panel.append(node('h3', 'snote-intake-heading', '고객 직접 입력'), node('p', 'snote-intake-note', content));
  }

  function open(customer = null) {
    close();
    fitSaleAddresses(true);
    const panel = byId('snote-intake-panel');
    if (!panel) return;
    panel.classList.add('snote-intake');
    const context = currentContext();
    if (!context.user || context.cloud?.ready !== true || typeof context.cloud.getAccessToken !== 'function' || typeof context.cloud.flush !== 'function') {
      unavailable(panel, '온라인 계정으로 로그인한 뒤 고객 입력 링크를 보낼 수 있습니다.');
      return;
    }
    if (!context.car || context.carId !== context.activeId || context.user.role === 'accountant') {
      unavailable(panel, '담당 차량의 판매 창에서 이용해 주세요.');
      return;
    }
    if (context.car.ownerId !== context.user.username) {
      unavailable(panel, '이 차량의 고객 입력 권한을 확인할 수 없습니다. 담당자 또는 공유 권한을 확인해 주세요.');
      return;
    }
    const s = {
      id: sequence, actor: context.user, username: context.user.username, role: context.user.role, carId: context.carId,
      cloud: context.cloud, canCreate: context.car.status !== '판매완료', controllers: new Set(),
      requests: [], link: null, busy: false, reading: false, blocked: false, loaded: false, timer: null, setupDiagnosticsJob: null, customerResetEpoch: 0,
      baseline: formValues(), applied: new Set(), appliedIds: new Set(), manualOnly: new Set(), selectedSubmission: null,
      unsavedImport: byId('zc72-sale-modal')?.dataset.snoteHistoryDirty === '1' || byId('zc72-sale-form')?.dataset.snote196ManualReset === '1'
    };
    if (typeof customer?.intakeSource?.requestId === 'string') s.appliedIds.add(customer.intakeSource.requestId);
    state = s;
    const head = node('div', 'snote-intake-head');
    s.indicator=node('span','snote-intake-badge','확인 중');
    head.append(node('h3', 'snote-intake-heading', '고객 직접 입력'),s.indicator);
    s.retry = button('다시 확인', 'snote-intake-button is-quiet', () => retry(s));
    s.retry.id = 'snote-intake-retry';
    head.append(s.retry);
    const line = node('div', 'snote-intake-compose');
    const label = node('label', 'snote-intake-phone-label', '문자 받을 휴대전화');
    label.htmlFor = 'snote-intake-phone';
    s.phone = node('input', 'snote-intake-phone');
    s.phone.id = 'snote-intake-phone';
    s.phone.type = 'tel';
    s.phone.inputMode = 'tel';
    s.phone.autocomplete = 'off';
    s.phone.maxLength = 20;
    s.phone.placeholder = '010-0000-0000';
    s.phone.value = phoneFormat(byId('zc72-phone')?.value || '');
    s.phone.addEventListener('input', () => { s.phone.value = phoneFormat(s.phone.value); });
    label.append(s.phone);
    s.create = button('입력 링크 문자 보내기', 'snote-intake-button is-primary', () => create(s));
    s.copy = button('최근 링크 복사', 'snote-intake-button', () => copy(s));
    line.append(label, s.create, s.copy);
    s.message = node('p', 'snote-intake-message');
    s.message.setAttribute('role', 'status');
    s.message.setAttribute('aria-live', 'polite');
    s.list = node('ul', 'snote-intake-list');
    s.list.setAttribute('aria-label', '고객 입력 요청 내역');
    s.signature = byId('snote-sale-signature');
    if (!s.signature) return;
    s.signature.setAttribute('aria-label', '고객 서명');
    panel.append(head, line, s.message, node('h4','sale-log-title','접수 내역'),s.list);
    if (!s.canCreate) message(s, '판매완료 차량은 새 링크를 보낼 수 없습니다. 기존 요청 내역만 확인할 수 있습니다.');
    renderRequests(s);
    renderSignature(s, customer?.customerSignature, customer?.customerSignatureSignedAt);
    renderReceiptDetails(s,customer?.receiptDetails);
    const observer = new MutationObserver(() => { if (!isCurrent(s)) close(); });
    s.observer = observer;
    for (const element of [byId('zc72-sale-modal'), byId('zc-cloud-gate'), byId('auth-shell')]) {
      if (element) observer.observe(element, { attributes: true, attributeFilter: ['hidden', 'class'] });
    }
    refresh(s, false);
  }

  document.addEventListener('visibilitychange', () => {
    const s = state;
    if (!s) return;
    clearTimeout(s.timer);
    if (!isCurrent(s)) { close(); return; }
    if (!document.hidden && !s.blocked && !s.listError) refresh(s, false);
  });
  document.addEventListener('reset', event => {
    if (event.target?.id === 'zc72-sale-form') {
      if(state&&isCurrent(state)){state.customerResetEpoch++;state.unsavedImport=true;state.signatureCleared=true;state.selectedSubmission=null;renderSignature(state,null);}
      fitSaleAddresses(true);
      const details=byId('snote-sale-receipt-details');if(details){details.replaceChildren();details.hidden=true;}
      const panel=byId('snote-sale-signature');if(panel)panel.replaceChildren(node('p','snote-sale-signature-empty','접수된 서명이 없습니다.'));
      window.snote222ContractSignature?.clear();window.snote250ReceiptSignature?.clear();
    }
  });
  document.addEventListener('input', event => {
    if (['zc72-address', 'zc72-mailing', 'zc73-address-detail', 'zc73-mailing-detail'].includes(event.target?.id)) fitSaleAddresses();
  });
  document.addEventListener('change', event => {
    if (['zc72-address', 'zc72-mailing', 'zc74-same-address'].includes(event.target?.id)) fitSaleAddresses(true);
  });
  window.addEventListener('resize', () => fitSaleAddresses(true));
  window.addEventListener('pagehide', close);
  window.snoteIntakeOpen = open;
  window.snoteIntakeClose = close;
  window.snoteIntakeSignatureForSave = signatureForSave;
  window.snote160ReceiptDetails = receiptDetailsValue;
  window.snote160ReceiptDetailsLoaded = function(customer){if(state&&isCurrent(state))renderReceiptDetails(state,customer?.receiptDetails);fitSaleAddresses(true);};
  window.snoteIntakeCustomerSaved = function () {
    const s = state;
    if (s && isCurrent(s)) { s.baseline = formValues(); s.unsavedImport = false; }
  };
  // Older/existing customers may keep their original canonical row when a signed intake arrives.
  // Resolve only through the authenticated owner/car API; never trust an image URL or a name alone.
  window.snoteResolveDocumentCustomer = async function(customer, current = () => true) {
    if (!customer || signatureValue(customer.customerSignature)) return customer;
    const actor = typeof currentUser !== 'undefined' ? currentUser : null, cloud = window.zc86Cloud;
    const work = window.SnoteContractWork?.context?.(customer.carId);
    const owned = () => {
      if (!current() || !actor || currentUser !== actor || cloud !== window.zc86Cloud || cloud?.ready !== true || customer.ownerId !== actor.username) return false;
      if (/^sc:/i.test(String(customer.carId))) return !!work && window.SnoteContractWork?.current?.(work) === true && work.car?.ownerId === actor.username;
      const car = window.snoteWorkCar?.(customer.carId) || (typeof cars !== 'undefined' ? cars.find(item => String(item.id) === String(customer.carId)) : null);
      return car?.ownerId === actor.username;
    };
    if (!cloud?.ready || !actor || customer.ownerId !== actor.username) return customer;
    if (!owned()) throw Error('문서의 고객이나 차량이 변경되었습니다.');
    const token = await cloud.getAccessToken();
    if (!owned()) throw Error('문서의 고객이나 차량이 변경되었습니다.');
    if (!token) throw Error('고객 서명을 확인하려면 다시 로그인해 주세요.');
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch(API, {method:'POST',cache:'no-store',credentials:'same-origin',referrerPolicy:'no-referrer',signal:controller.signal,
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({action:'list',carId:String(customer.carId)})});
      const result = await response.json();
      if (!owned()) throw Error('문서의 고객이나 차량이 변경되었습니다.');
      if (!response.ok || result?.ok !== true || !Array.isArray(result.requests) || result.requests.length > 5) throw Error('휴대폰으로 접수된 고객 서명을 확인하지 못했습니다. 다시 열어 주세요.');
      const name = value => text(value).trim().replace(/\s+/g,' '), phone = digits(customer.phone);
      if (!name(customer.name) || !/^01\d{8,9}$/.test(phone)) return customer;
      const source = result.requests.filter(item => item && item.submittedAt && !item.revokedAt && item.status === 'submitted' &&
        (!customer.intakeSource?.requestId || customer.intakeSource.requestId === item.id) &&
        name(item.submission?.name) === name(customer.name) && digits(item.submission?.phone || item.phone) === phone && signatureValue(item.submission?.signature))
        .sort((a,b) => Date.parse(b.submittedAt)-Date.parse(a.submittedAt))[0];
      if (!source) return customer;
      return {...customer, customerSignature:signatureValue(source.submission.signature), customerSignatureSignedAt:source.submission.signedAt || source.submittedAt,
        intakeSource:{requestId:source.id,submittedAt:source.submittedAt},receiptDetails:receiptDetailsValue(source.submission.receiptDetails), ...jointOwnershipFields(source.submission)};
    } finally {clearTimeout(timer);}
  };
  window.snoteRenderCustomerSignature = drawSignature;
  window.snoteCustomerSignatureImage = function (value) {
    const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 240;
    return drawSignature(canvas, value, { documentInk: true }) ? canvas.toDataURL('image/png') : '';
  };
})();
