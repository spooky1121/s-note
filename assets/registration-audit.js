// Admin-only, in-memory comparison. No background reads, storage or uploads.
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
    '<p>차량 정보만 포함하도록 영역을 선택하세요. 소유자 정보와 주소, 식별번호는 제외하세요.</p>',
    '<p>16개 대조값은 원본을 보고 분석 전에 확인하세요. 날짜는 YYYY-MM-DD, 제작연월은 YYYY-MM, 수치는 단위 없이 입력하세요. 빈칸은 일치로 세지 않습니다.</p>',
    '<img hidden alt="선택한 분석 영역">',
    '<table><thead><tr><th>항목</th><th>대조값</th><th>인식 결과</th><th>판정</th></tr></thead><tbody></tbody></table>',
    '<div class="audit-basis"><label>취득일 <input type="date" autocomplete="off"></label>',
    '<label><input type="checkbox"> 취득 전 용도 변경 없음 확인</label></div>',
    '<p class="audit-value" role="status"></p>',
    '<p class="audit-message" role="status"></p><footer>',
    '<button type="button" data-action="crop">등록증 영역 선택</button>',
    '<button type="button" data-action="run">선택 영역 1회 분석</button>',
    '<button type="button" data-action="skip">건너뛰기</button>',
    '<button type="button" data-action="price">고시표만 다시 대조</button>',
    '<button type="button" data-action="next">다음 등록증</button>',
    '<button type="button" data-action="retry">불일치·미인식·건너뛴 건 재검사</button>',
    '</footer></div>'
  ].join('');
  document.body.append(dialog);
  const find = selector => dialog.querySelector(selector);
  const action = id => find('[data-action="' + id + '"]');
  const body = find('tbody'), status = find('strong'), message = find('.audit-message'), preview = find('img');
  const date=find('[type=date]'), history=find('[type=checkbox]'), price=find('.audit-value');
  const actor = () => typeof currentUser === 'undefined' ? window.SnoteRegistrationAuditBridge : currentUser;
  let session, timer;
  function clearImage() {
    if (preview.hasAttribute('src')) URL.revokeObjectURL(preview.src);
    preview.removeAttribute('src');
    preview.hidden = true;
    if (session) session.crop = null;
  }
  function reset() {
    if (session?.choosing) window.SnoteRegistrationCrop?.cancel?.();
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
    let allowed = false;
    try {
      allowed = !overlay.hidden && bridge?.valid() === true &&
        (typeof currentUser === 'undefined' || currentUser?.role === 'admin');
    } catch { /* A session in transition is not eligible. */ }
    if (session && (!allowed || session.bridge !== bridge || session.actor !== actor() || !dialog.open)) reset();
    open.hidden = !allowed;
    if (!overlay.hidden && !timer) timer = setInterval(refresh, 750);
    if (overlay.hidden) { clearInterval(timer); timer = null; }
    return allowed;
  }
  const valid = s => !!s && refresh() && session === s;
  function show(s, step, copy = '') {
    s.step = step;
    const complete = s.items.filter(item => item.results);
    const totals = {일치:0, 불일치:0, 누락:0, '대조값 없음':0};
    for (const item of complete) for (const result of item.results) totals[result]++;
    const item = s.queue[0];
    status.textContent = item ? '목록 ' + (item.index+1) + '번 · 완료 ' + complete.length + '/' + s.items.length +
      ' · 일치 ' + totals.일치 + ' · 불일치 ' + totals.불일치 + ' · 누락 ' + totals.누락 +
      ' · 대조값 없음 ' + totals['대조값 없음'] + ' · 건너뜀 ' + s.items.filter(it=>it.skipped).length +
      ' · 16개 모두 일치 ' + complete.filter(it=>it.results.every(r=>r==='일치')).length + '건' : '';
    message.textContent = copy;
    action('crop').hidden = !['select','ready'].includes(step);
    action('run').hidden = step !== 'ready';
    action('skip').hidden = !['select','ready'].includes(step);
    action('price').hidden = step!=='done'||!item?.actual;
    date.disabled=history.disabled=step==='busy';
    find('.audit-basis').hidden=!item;
    action('next').hidden = step !== 'done' || s.queue.length < 2;
    action('retry').hidden = step !== 'done' || s.queue.length > 1 || !s.items.some(retryable);
    for (const input of body.querySelectorAll('input')) input.disabled = !!item?.results || step === 'busy';
  }
  function render(s) {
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
    const s = session = {bridge:window.SnoteRegistrationAuditBridge, actor:actor(), items:[], queue:[]};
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
    if (!valid(s) || !['select','ready'].includes(s.step)) return;
    clearImage();
    show(s,'busy','등록증을 불러오는 중입니다.');
    try {
      const original = await s.bridge.image(s.queue[0].index);
      if (!valid(s)) return;
      s.choosing = true;
      const crop = await window.SnoteRegistrationCrop.choose(original,{specsOnly:true});
      if (!valid(s)) return;
      if (!(crop instanceof Blob) || !crop.size || crop === original) return show(s,'select','분석할 영역을 다시 선택하세요.');
      preview.src = URL.createObjectURL(crop);
      preview.hidden = false;
      s.crop = crop;
      show(s,'ready','개인정보가 없는지 확인하세요. 분석을 누르면 선택한 영역만 Google Vision에 전송됩니다.');
    } catch { if (valid(s)) show(s,'select','등록증 영역을 불러오지 못했습니다.'); }
    finally { s.choosing = false; }
  };
  action('run').onclick = async () => {
    const s = session;
    if (!valid(s) || s.step !== 'ready' || !s.crop) return;
    const crop = s.crop, item = s.queue[0];
    if (!item.results) item.expected = [...body.querySelectorAll('input')].map(input => clean(input.value));
    clearImage();
    show(s,'busy','선택한 영역을 분석하는 중입니다.');
    try {
      const data = await s.bridge.recognize(crop);
      if (!valid(s)) return;
      if (!data?.fields && !data?.taxEvidence) throw Error();
      const first=!item.results;
      item.conflicts=[...new Set([...(item.conflicts||[]),...(data.taxEvidence?.conflicts||[])])]
        .filter(key=>data.taxEvidence?.[key]==null);
      const raw=compare(item,data);
      const enriched=await window.SnoteRegistrationCatalog?.enrich({...data.taxEvidence,model:raw.actual[3],registrationFormat:raw.actual[4]});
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
      await evaluatePrice(s,item);
    } catch { if (valid(s)) show(s,'select','분석에 실패했습니다. 영역을 다시 선택하세요.'); }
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
  dialog.addEventListener('close', () => { if (!dialog.open) { reset(); refresh(); } });
  window.addEventListener('snote:auth-reset', reset);
  window.addEventListener('pagehide', reset);
  new MutationObserver(refresh).observe(overlay,{attributes:true,attributeFilter:['hidden']});
  window.SnoteRegistrationAudit = Object.freeze({refresh, reset, fitDialog});
  refresh();
})();
