// Mobile can read support replies from the notification dialog without starting a chat.
(() => {
  'use strict';
  const dialog = document.getElementById('snote-notifications-dialog');
  const profile = document.getElementById('snote-profile-trigger');
  const vehicleStatus = dialog?.querySelector('.notification-status');
  if (!vehicleStatus || !profile || document.getElementById('mobile-support-replies')) return;
  const mobile = matchMedia('(max-width:760px)');
  const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
  const section = document.createElement('section');
  section.id = 'mobile-support-replies';
  section.hidden = true;
  section.innerHTML = `
    <button type="button" id="mobile-support-toggle" aria-expanded="false" aria-controls="mobile-support-body"></button>
    <div id="mobile-support-body" hidden>
      <div class="mobile-support-list"></div>
      <p class="mobile-support-status" aria-live="polite"></p>
      <button type="button" class="mobile-support-older" hidden>이전 답변 보기</button>
      <button type="button" class="mobile-support-retry" hidden>읽음 처리 다시 시도</button>
    </div>`;
  vehicleStatus.after(section);
  const toggle = section.querySelector('#mobile-support-toggle'), panel = section.querySelector('#mobile-support-body');
  const list = section.querySelector('.mobile-support-list'), status = section.querySelector('.mobile-support-status');
  const older = section.querySelector('.mobile-support-older'), retry = section.querySelector('.mobile-support-retry');
  let view = null;
  function context() {
    try {
      const api = window.snoteSupportChatBridge, ctx = api?.context();
      return ctx && api.current(ctx) === true ? ctx : null;
    } catch { return null; }
  }
  function current(s) {
    if (!s || s !== view || !dialog.open || !mobile.matches || s.api !== window.snoteSupportChatBridge) return false;
    try { return s.api.current(s.ctx) === true; } catch { return false; }
  }
  function clear() {
    if (view) {
      clearInterval(view.guard);
      cancelAnimationFrame(view.frame);
      view.rows.clear();
    }
    view = null;
    list.replaceChildren();
    status.textContent = '';
    panel.hidden = section.hidden = retry.hidden = older.hidden = true;
    toggle.setAttribute('aria-expanded','false');
    vehicleStatus.classList.remove('mobile-support-has-replies');
  }
  function sync() {
    if (view && !current(view)) clear();
    const count = Number(profile.dataset.supportCount);
    const available = Number.isSafeInteger(count) && count > 0;
    section.hidden = !dialog.open || !mobile.matches || (!view && !available) || !context();
    // Leave the vehicle loader, errors and list alone.
    const empty = /^새(?:로운)? 알림이 없습니다\.?$/.test(vehicleStatus.textContent.trim());
    vehicleStatus.classList.toggle('mobile-support-has-replies', !section.hidden && empty);
    if (!section.hidden) toggle.textContent = view ? '상담 답변 접기' : '미확인 상담 ' + (count > 99 ? '99+' : count) + '건 보기';
  }
  function queueRead() {
    const s = view;
    if (!s || s.frame || !s.rows.size || document.hidden) return;
    s.frame = requestAnimationFrame(() => {
      s.frame = 0;
      if (!current(s) || document.hidden) return;
      // Never acknowledge a reply below the fold until the reader scrolls to it.
      const box = dialog.getBoundingClientRect(), top = Math.max(0, box.top), bottom = Math.min(innerHeight, box.bottom);
      for (const [id, row] of s.rows) {
        const rect = row.getBoundingClientRect();
        if (rect.width && rect.height && rect.bottom > top && rect.top < bottom) s.seen.add(id);
      }
      void acknowledge(s);
    });
  }
  async function acknowledge(s) {
    if (!current(s) || document.hidden || s.reading || !s.seen.size || !retry.hidden) return;
    const messageIds = [...s.seen].slice(0,100);
    s.reading = true;
    try {
      const result = await s.api.read(s.ctx, {messageIds});
      if (!Number.isSafeInteger(result?.unreadCount) || result.unreadCount < 0) throw Error();
      if (s.api === window.snoteSupportChatBridge && s.api.current(s.ctx)) window.dispatchEvent(new Event('snote:support-refresh'));
      if (!current(s)) return;
      for (const id of messageIds) { s.rows.delete(id); s.seen.delete(id); }
      if (!result.unreadCount) older.hidden = true;
    } catch {
      if (current(s)) { retry.hidden = false; status.textContent = '답변을 읽음으로 저장하지 못했습니다.'; }
    } finally {
      s.reading = false;
      if (current(s) && retry.hidden && s.seen.size) void acknowledge(s);
    }
  }
  async function load(s) {
    if (!current(s) || s.loading) return;
    s.loading = true;
    older.disabled = true;
    status.textContent = '상담 답변을 불러오고 있습니다.';
    try {
      const page = await s.api.history(s.ctx, {limit:50, before:s.before});
      if (!current(s)) return;
      const owner = page?.conversation;
      if (owner && (owner.userId !== s.ctx.userId || owner.companyId !== s.ctx.companyId)) throw Error();
      if (!Array.isArray(page?.messages) || page.messages.length > 50 ||
          (page.hasMore && (!Number.isSafeInteger(page.nextBefore) || page.nextBefore <= 0 || (s.before && page.nextBefore >= s.before)))) throw Error();
      for (const message of [...page.messages].reverse()) {
        if (message?.sender !== 'operator' || message.readAt !== null || typeof message.id !== 'string' || !uuid.test(message.id) || typeof message.text !== 'string' || !message.text.trim() || s.ids.has(message.id)) continue;
        const row = document.createElement('article'), body = document.createElement('p');
        row.className = 'mobile-support-reply';
        const date = new Date(message.createdAt);
        if (Number.isFinite(+date)) {
          const time = document.createElement('time');
          time.textContent = date.toLocaleString('ko-KR', { timeZone:'Asia/Seoul' });
          row.append(time);
        }
        body.textContent = message.text;
        row.append(body);
        list.append(row);
        s.ids.add(message.id);
        s.rows.set(message.id, body);
      }
      s.before = page.nextBefore;
      older.hidden = !page.hasMore || page.unreadCount === 0;
      older.textContent = '이전 답변 보기';
      status.textContent = s.ids.size ? '' : older.hidden ? '미확인 상담 답변이 없습니다.' : '이전 답변을 확인해 주세요.';
      if (page.unreadCount === 0) window.dispatchEvent(new Event('snote:support-refresh'));
      queueRead();
    } catch {
      if (current(s)) {
        status.textContent = '상담 답변을 불러오지 못했습니다.';
        older.textContent = '다시 불러오기';
        older.hidden = false;
      }
    } finally {
      s.loading = false;
      if (current(s)) older.disabled = false;
    }
  }
  toggle.onclick = () => {
    if (view) { clear(); sync(); return; }
    sync();
    const ctx = context();
    if (section.hidden || !ctx) return;
    view = {ctx, api:window.snoteSupportChatBridge, before:null, ids:new Set(), rows:new Map(), seen:new Set()};
    view.guard = setInterval(() => { if (!current(view)) clear(); }, 500);
    toggle.setAttribute('aria-expanded','true');
    panel.hidden = false;
    sync();
    void load(view);
  };
  older.onclick = () => void load(view);
  retry.onclick = () => { retry.hidden = true; status.textContent = ''; void acknowledge(view); };
  new MutationObserver(sync).observe(profile,{attributes:true,attributeFilter:['data-support-count']});
  new MutationObserver(sync).observe(vehicleStatus,{childList:true,subtree:true,characterData:true});
  new MutationObserver(records => {
    if (!dialog.open || records.some(change => change.oldValue !== null)) clear();
    sync();
  }).observe(dialog,{attributes:true,attributeOldValue:true,attributeFilter:['open']});
  dialog.addEventListener('scroll',queueRead,{passive:true});
  mobile.addEventListener('change',sync);
  window.addEventListener('resize',queueRead);
  document.addEventListener('visibilitychange',() => { sync(); queueRead(); });
  window.addEventListener('snote:auth-reset',clear);
  window.addEventListener('pagehide',clear);
  sync();
})();
