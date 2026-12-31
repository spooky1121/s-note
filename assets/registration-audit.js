// Admin-only, in-memory comparison. Each original read and each OCR submission
// needs a separate decision for the current registration.
(() => {
  'use strict';
  // A native dialog cannot rely on the layout viewport when the IME opens.
  function fitDialog(dialog){
    const viewport=window.visualViewport;
    function fit(){
      if(!dialog.open)return;
      const available=viewport?.height||window.innerHeight;
      const height=Math.min(960,Math.max(1,available-16));
      dialog.style.setProperty('--audit-top',Math.round((viewport?.offsetTop||0)+(available-height)/2)+'px');
      dialog.style.setProperty('--audit-height',Math.floor(height)+'px');
    }
    function reveal(){
      fit();
      const input=document.activeElement;
      if(dialog.contains(input)&&input?.tagName==='INPUT')
        requestAnimationFrame(()=>{if(input===document.activeElement)input.scrollIntoView({block:'nearest'});});
    }
    fit();
    (viewport||window).addEventListener('resize',reveal);
    viewport?.addEventListener('scroll',fit);
    dialog.addEventListener('close',()=>{
      (viewport||window).removeEventListener('resize',reveal);
      viewport?.removeEventListener('scroll',fit);
    },{once:true});
  }
  const overlay = document.getElementById('zc-auto-reg-overlay');
  const drop = document.getElementById('zc-auto-reg-drop');
  if (!overlay || !drop || window.SnoteRegistrationAudit) return;
  const {keys,labels,clean,expected,compare,retryable,assess}=window.SnoteRegistrationComparison;
  const open = document.createElement('button');
  open.type = 'button';
  open.id = 'snote-registration-audit-open';
  open.textContent = '등록증 대조 검사';
  open.hidden = true;
  drop.before(open);
  const dialog = document.createElement('dialog');
  dialog.className = 'snote-popup-native';
  dialog.id = 'snote-registration-audit';
  dialog.setAttribute('aria-labelledby','registration-audit-title');
  dialog.innerHTML = [
    '<header><h2 id="registration-audit-title">등록증 대조 검사</h2><button type="button" data-action="close">닫기</button></header>',
    '<div class="snote-popup-native-body"><strong role="status"></strong>',
    '<section class="audit-consent">',
    '<p>동의한 등록증 한 장의 원본을 Supabase에서 이 기기로 불러옵니다. 원본은 업로드하지 않고 이 기기에서 차량 정보 영역만 자동으로 잘라냅니다.</p>',
    '<p>분석을 누르면 직접 확인한 미리보기만 S-NOTE 서버를 통해 Google Vision으로 전송됩니다. 인식 결과는 S-NOTE로 돌아옵니다. 원하면 차명·형식 등으로 Supabase 고시 기준가격을 대조할 수 있습니다.</p>',
    '<label hidden><input type="checkbox" data-consent="read" autocomplete="off" disabled> 이 등록증 원본 1건을 이 기기로 불러오는 데 동의합니다.</label>',
    '<button type="button" data-action="crop" disabled>원본 불러와 미리보기</button>',
    '<img hidden alt="Google Vision에 전송할 차량 정보 영역">',
    '<label hidden><input type="checkbox" data-consent="privacy" autocomplete="off" disabled> 미리보기 전체를 확인했습니다. 소유자 정보, 주민등록번호 등 식별번호, 주소, 차대번호(VIN), 차량번호가 보이지 않음을 확신합니다.</label>',
    '<label hidden><input type="checkbox" data-consent="price" autocomplete="off" disabled> Supabase 고시표에서 기준가격도 확인합니다 (선택).</label>',
    '<p class="audit-message" role="status"></p>',
    '<button type="button" data-action="run" disabled>미리보기만 Google Vision으로 1회 분석</button>',
    '<button type="button" data-action="discard">미리보기 취소</button>',
    '<button type="button" data-action="skip">건너뛰기</button>',
    '</section>',
    '<p>16개 대조값은 원본을 보고 분석 전에 확인하세요. 날짜는 YYYY-MM-DD, 제작연월은 YYYY-MM, 수치는 단위 없이 입력하세요. 빈칸은 일치로 세지 않습니다.</p>',
    '<table><thead><tr><th>항목</th><th>대조값</th><th>인식 결과</th><th>판정</th></tr></thead><tbody></tbody></table>',
    '<div class="audit-basis"><label>취득일 <input type="date" autocomplete="off"></label>',
    '<label><input type="checkbox"> 취득 전 용도 변경 없음 확인</label></div>',
    '<p class="audit-value" role="status"></p>',
    '<footer>',
    '<button type="button" data-action="price">Supabase 고시표만 대조</button>',
    '<button type="button" data-action="next">다음 등록증</button>',
    '<button type="button" data-action="retry">불일치·미인식·건너뛴 건 재검사</button>',
    '</footer></div>'
  ].join('');
  document.body.append(dialog);
  const find = selector => dialog.querySelector(selector);
  const action = id => find('[data-action="' + id + '"]');
  const body = find('tbody'), status = find('strong'), message = find('.audit-message'), preview = find('img');
  const date=find('[type=date]'), history=find('.audit-basis [type=checkbox]'), price=find('.audit-value');
  const read=find('[data-consent=read]'), privacy=find('[data-consent=privacy]'), matchPrice=find('[data-consent=price]');
  const actor = () => typeof currentUser === 'undefined' ? window.SnoteRegistrationAuditBridge : currentUser;
  const company = () => clean(window.zc86Cloud?.company || actor()?.company);
  let session, timer;
  function clearImage() {
    for (const control of [read,privacy,matchPrice]) {
      control.checked = false;
      control.disabled = true;
    }
    action('crop').disabled = action('run').disabled = true;
    preview.removeAttribute('src');
    preview.hidden = true;
    if (session?.previewURL) URL.revokeObjectURL(session.previewURL);
    if (session) session.previewURL = session.crop = null;
  }
  function reset() {
    session?.controller.abort();
    if (session?.proposing) window.SnoteRegistrationCrop?.cancel?.();
    clearImage();
    if (session) { session.bridge.release?.(); session.items.length = 0; session.queue.length = 0; }
    session = null;
    body.replaceChildren();
    status.textContent = message.textContent = price.textContent = date.value = '';
    history.checked=false;
    if (dialog.open) dialog.close();
    open.hidden = true;
    clearInterval(timer);
    timer = null;
  }
  function refresh() {
    const bridge = window.SnoteRegistrationAuditBridge;
    let allowed = false, current = false;
    try {
      allowed = !overlay.hidden && bridge?.valid() === true &&
        (typeof currentUser === 'undefined' || currentUser?.role === 'admin');
      current = allowed && session?.bridge === bridge && session.actor === actor() &&
        session.company === company() && (!bridge.current || bridge.current() === true);
    } catch { /* A session in transition is not eligible. */ }
    if (session && (!current || !dialog.open)) reset();
    open.hidden = !allowed;
    if (!overlay.hidden && !timer) timer = setInterval(refresh, 750);
    if (overlay.hidden) { clearInterval(timer); timer = null; }
    return allowed;
  }
  const valid = s => !!s && refresh() && session === s;
  const loaded = s => !!s.crop && preview.src === s.previewURL && preview.complete &&
    preview.naturalWidth > 0 && preview.naturalHeight > 0;
  function updateConsent() {
    const s = session;
    action('crop').disabled = s?.step !== 'select' || !read.checked;
    action('run').disabled = s?.step !== 'ready' || !privacy.checked || preview.hidden || !loaded(s);
  }
  read.onchange = privacy.onchange = updateConsent;
  function show(s, step, copy = '') {
    s.step = step;
    const complete = s.items.filter(item => item.results);
    const totals = {일치:0, 불일치:0, 누락:0, '대조값 없음':0};
    for (const item of complete) for (const result of item.results) totals[result]++;
    const item = s.queue[0];
    status.textContent = item ? '현재 상사 ' + s.company + ' · 등록증 ' + s.items.length + '건 · 목록 ' +
      (item.index+1) + '번 · 완료 ' + complete.length + '/' + s.items.length +
      ' · 일치 ' + totals.일치 + ' · 불일치 ' + totals.불일치 + ' · 누락 ' + totals.누락 +
      ' · 대조값 없음 ' + totals['대조값 없음'] + ' · 건너뜀 ' + s.items.filter(it=>it.skipped).length +
      ' · 16개 모두 일치 ' + complete.filter(it=>it.results.every(r=>r==='일치')).length + '건' : '';
    message.textContent = copy;
    read.parentElement.hidden = read.disabled = action('crop').hidden = step !== 'select';
    for (const control of [privacy,matchPrice]) control.parentElement.hidden = control.disabled = step !== 'ready';
    action('run').hidden = action('discard').hidden = step !== 'ready';
    updateConsent();
    action('skip').hidden = !['select','ready'].includes(step);
    action('price').hidden = step!=='done'||!item?.actual;
    date.disabled=history.disabled=step==='busy';
    find('.audit-basis').hidden=!item;
    action('next').hidden = step !== 'done' || s.queue.length < 2;
    action('retry').hidden = step !== 'done' || s.queue.length > 1 || !s.items.some(retryable);
    for (const input of body.querySelectorAll('input')) input.disabled = !!item?.results || step === 'busy';
  }
  function render(s) {
    clearImage();
    const item = s.queue[0];
    body.replaceChildren();
    price.textContent='';
    date.value=item.acquiredOn;
    history.checked=item.unchanged;
    keys.forEach((key,i) => {
      const label=labels[key];
      const row = body.insertRow();
      row.insertCell().textContent = label;
      const input = document.createElement('input');
      input.setAttribute('aria-label', label + ' 대조값');
      input.autocomplete = 'off';
      input.maxLength = 200;
      input.value = item.expected[i];
      row.insertCell().append(input);
      row.insertCell().textContent = item.actual?.[i] || '—';
      row.insertCell().textContent = item.results?.[i] || '—';
    });
    show(s,'select',item.results ? '기존 대조값으로 불일치·미인식 항목만 다시 판정합니다.' : '');
    find('.snote-popup-native-body').scrollTop = 0;
  }
  open.onclick = async () => {
    if (!refresh() || session) return;
    const s = session = {bridge:window.SnoteRegistrationAuditBridge, actor:actor(), company:company(),
      controller:new AbortController(), items:[], queue:[]};
    dialog.showModal();fitDialog(dialog);
    show(s,'busy','검사 목록을 불러오는 중입니다.');
    try {
      const items = await s.bridge.list();
      if (!valid(s)) return;
      s.items = items.map(row => ({
        index:row.index, expected:expected(row), acquiredOn:clean(row.purchaseAt), unchanged:false
      }));
      s.queue = s.items.slice();
      if (s.queue.length) render(s);
      else show(s,'empty','검사할 등록증이 없습니다.');
    } catch { if (valid(s)) show(s,'empty','검사 목록을 불러오지 못했습니다.'); }
  };
  action('crop').onclick = async () => {
    const s = session;
    if (!valid(s) || s.step !== 'select' || !read.checked || action('crop').disabled) return;
    clearImage();
    show(s,'busy','등록증을 불러오는 중입니다.');
    try {
      const original = await s.bridge.image(s.queue[0].index,{consent:true});
      if (!valid(s)) return;
      if (!(original instanceof Blob) || !original.size) throw Error();
      s.proposing = true;
      const crop = await window.SnoteRegistrationCrop.propose(original);
      s.proposing = false;
      if (!valid(s)) return;
      if (!(crop instanceof Blob) || !crop.size || crop === original)
        return show(s,'select','안전한 영역을 자동으로 구분하지 못했습니다. 전송하지 않고 건너뛰세요.');
      s.crop = crop;
      preview.src = s.previewURL = URL.createObjectURL(crop);
      await preview.decode();
      if (!valid(s)) return;
      if (!loaded(s)) throw Error();
      preview.hidden = false;
      privacy.checked = matchPrice.checked = false;
      show(s,'ready','개인정보가 보이거나 조금이라도 의심스러우면 전송하지 말고 건너뛰세요.');
    } catch {
      if (!valid(s)) return;
      clearImage();
      show(s,'select','등록증 미리보기를 불러오지 못했습니다. 전송하지 않았습니다.');
    } finally { s.proposing = false; }
  };
  action('discard').onclick = () => {
    const s = session;
    if (!valid(s) || s.step !== 'ready') return;
    clearImage();
    show(s,'select','미리보기를 취소했습니다. 전송하지 않았습니다.');
  };
  action('run').onclick = async () => {
    const s = session;
    if (!valid(s) || s.step !== 'ready' || !privacy.checked || action('run').disabled) return;
    const crop = s.crop, item = s.queue[0], withPrice = matchPrice.checked;
    try {
      if (preview.hidden || !loaded(s) || window.SnoteRegistrationCrop.confirmPreview(crop) !== true) throw Error();
    } catch {
      clearImage();
      return show(s,'select','미리보기를 확인할 수 없어 전송하지 않았습니다.');
    }
    if (!item.results) item.expected = [...body.querySelectorAll('input')].map(input => clean(input.value));
    clearImage();
    show(s,'busy','확인한 영역을 분석하는 중입니다.');
    try {
      const data = await s.bridge.recognize(crop,s.controller.signal);
      if (!valid(s)) return;
      if (!data?.fields && !data?.taxEvidence) throw Error();
      const first=!item.results;
      item.conflicts=[...new Set([...(item.conflicts||[]),...(data.taxEvidence?.conflicts||[])])]
        .filter(key=>data.taxEvidence?.[key]==null);
      const raw=compare(item,data);
      // Catalogue enrichment may otherwise query the price table for a missing origin.
      const enriched=await window.SnoteRegistrationCatalog?.enrich(
        {...data.taxEvidence,model:raw.actual[3],registrationFormat:raw.actual[4]},
        withPrice ? undefined : {search:async()=>({total:0,candidates:[]})});
      if(!valid(s))return;
      Object.assign(item,enriched?compare(item,{...data,taxEvidence:enriched.data}):raw,{skipped:false});
      item.sources={...item.sources,...enriched?.derived};
      if(first||!item.manufactureYear||item.results[8]==='일치')item.manufactureYear=clean(data.taxEvidence?.manufactureYear);
      if(item.actual[8]&&item.results[8]==='일치')item.manufactureYear=item.actual[8].slice(0,4);
      item.results.forEach((result,i)=>{
        const cells=body.rows[i].cells;
        cells[2].textContent=item.actual[i]||(keys[i]==='maxPayloadKg'&&data.payloadZeroCandidate?'0 추정 · 원본 확인':'—');
        if(item.sources[keys[i]])cells[2].textContent+=' · '+item.sources[keys[i]];
        cells[3].textContent=cells[3].dataset.result=result;
      });
      if (withPrice) await evaluatePrice(s,item);
      else show(s,'done',s.queue.length===1?'목록 끝입니다. 닫으면 결과가 삭제됩니다.':'');
    } catch { if (valid(s)) show(s,'select','분석에 실패했습니다. 다시 검사하려면 원본을 새로 불러오세요.'); }
  };
  async function evaluatePrice(s,item) {
    item.acquiredOn=date.value;
    item.unchanged=history.checked;
    show(s,'busy','2027년 고시표를 조회하고 있습니다.');
    let text;
    try{
      text=await assess(item,window.SnoteVehiclePriceLookup,window.SnoteVehicleStandardValue,window.snoteVehicleTaxonomyBridge);
    }catch{ text='시가표준액 확인 필요 · 취득 조건과 고시 자료 연결을 확인해 주세요.'; }
    if(!valid(s)||s.queue[0]!==item)return;
    price.textContent=text;
    show(s,'done',s.queue.length===1?'목록 끝입니다. 닫으면 결과가 삭제됩니다.':'');
  }
  action('price').onclick=()=>{
    const s=session;
    if(valid(s)&&s.step==='done'&&s.queue[0]?.actual)return evaluatePrice(s,s.queue[0]);
  };
  date.oninput=history.onchange=()=>{price.textContent='';};
  action('skip').onclick=()=>{
    const s=session;
    if(!valid(s)||!['select','ready'].includes(s.step))return;
    clearImage();
    const item=s.queue[0];
    item.skipped=true;
    if(!item.results)item.expected=[...body.querySelectorAll('input')].map(input=>clean(input.value));
    if(s.queue.length>1){s.queue.shift();render(s);}
    else show(s,'done','목록 끝입니다. 건너뛴 등록증은 재검사할 수 있습니다.');
  };
  action('next').onclick = () => {
    const s = session;
    if (!valid(s) || s.step !== 'done' || s.queue.length < 2) return;
    s.queue.shift();
    render(s);
  };
  action('retry').onclick = () => {
    const s = session;
    if (!valid(s) || s.step !== 'done' || s.queue.length > 1) return;
    const retry = s.items.filter(retryable);
    if (retry.length) { s.queue = retry; render(s); }
  };
  action('close').onclick = () => { reset(); refresh(); };
  dialog.addEventListener('cancel', event => { event.preventDefault(); reset(); refresh(); });
  dialog.addEventListener('close', () => { if (!dialog.open) { reset(); refresh(); } });
  window.addEventListener('snote:auth-reset', reset);
  window.addEventListener('pagehide', reset);
  new MutationObserver(refresh).observe(overlay,{attributes:true,attributeFilter:['hidden']});
  window.SnoteRegistrationAudit = Object.freeze({refresh, reset, fitDialog});
  refresh();
})();
