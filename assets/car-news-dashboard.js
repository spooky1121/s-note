// Mount only after the dashboard has finished painting. No news request is
// involved in login, dashboard snapshots, the vehicle store or settlement.
(function (root) {
  'use strict';
  if (root.snoteCarNewsBridge) return;
  const home = () => document.getElementById('snote-dashboard-home');
  const pending = new Set();
  let loading = false;

  function context() {
    const el = home();
    if (!el || el.hidden || el.dataset.state !== 'ready') return null;
    const scope = root.snoteCompanyPurchaseBridge?.context();
    const dashboard = root.snoteHomeDashboardContext?.();
    if (!scope?.ready || !scope.companyId || !scope.userId || !dashboard?.key ||
        dashboard.loading || dashboard.locked || !['dealer','accountant','admin'].includes(scope.role)) return null;
    return Object.freeze({
      key: dashboard.key,
      cacheKey: JSON.stringify([scope.companyId, scope.userId, scope.role]),
      canEdit: scope.role === 'admin'
    });
  }
  function current(expected) {
    const now = context();
    return !!now && now.key === expected?.key && now.cacheKey === expected.cacheKey && now.canEdit === expected.canEdit;
  }
  const denied = status => Object.assign(Error('NEWS_UNAVAILABLE'), {status});
  async function request(scope, write, data) {
    if (!current(scope) || (write && !scope.canEdit)) throw denied(403);
    const token = await root.zc86Cloud?.getAccessToken?.();
    if (!token || !current(scope)) throw denied(401);
    const ctrl = new AbortController();
    pending.add(ctrl);
    const timer = setTimeout(() => ctrl.abort(), write ? 32000 : 16000);
    try {
      const response = await fetch('/api/news.json', {
        method: write ? 'POST' : 'GET', mode: 'same-origin', credentials: 'omit',
        cache: 'no-store', redirect: 'error', signal: ctrl.signal,
        headers: {Accept: 'application/json', Authorization: 'Bearer ' + token,
          ...(write ? {'Content-Type': 'application/json'} : {})},
        ...(write ? {body: JSON.stringify(data)} : {})
      });
      if (!response.ok) throw denied(response.status);
      if (!response.headers.get('Content-Type')?.startsWith('application/json')) throw denied(502);
      const value = await response.json();
      if (!current(scope) || ctrl.signal.aborted) throw denied(403);
      return value;
    } finally {
      clearTimeout(timer);
      pending.delete(ctrl);
    }
  }
  root.snoteCarNewsBridge = Object.freeze({
    context, current, read: scope => request(scope, false), save: (scope, data) => request(scope, true, data)
  });

  function reset() {
    for (const controller of pending) controller.abort();
    root.SnoteCarNews?.reset();
    document.getElementById('snote-car-news')?.remove();
  }
  function attach() {
    if (document.hidden || !context()) return;
    let target = document.getElementById('snote-car-news');
    if (!target) {
      target = document.createElement('div');
      target.id = 'snote-car-news';
      home().append(target);
    }
    if (!root.SnoteCarNews) {
      target.setAttribute('aria-busy', 'true');
      target.textContent = '오늘의 자동차 뉴스를 불러오는 중입니다.';
      if (loading) return;
      loading = true;
      const style = document.createElement('link');
      style.rel = 'stylesheet';
      style.href = 'assets/car-news.css?v=2.417';
      const script = document.createElement('script');
      script.async = true;
      script.src = 'assets/car-news.js?v=2.422';
      script.onload = script.onerror = () => {
        loading = false;
        if (root.SnoteCarNews) return attach();
        script.remove();
        style.remove();
        const host = document.getElementById('snote-car-news');
        if (!host || !context()) return;
        host.setAttribute('aria-busy', 'false');
        host.dataset.carNewsState = 'error';
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.textContent = '자동차 뉴스 다시 불러오기';
        retry.addEventListener('click', attach);
        host.replaceChildren(retry);
      };
      document.head.append(style, script);
      return;
    }
    root.SnoteCarNews.mount(target);
  }
  root.addEventListener('snote:home-dashboard-rendered', attach);
  root.addEventListener('snote:route-changed', event => {
    if (event.detail?.page !== 'dashboard') reset();
    else attach();
  });
  root.addEventListener('snote:auth-reset', reset);
  root.addEventListener('pagehide', reset);
  root.addEventListener('pageshow', attach);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) attach(); });
  attach();
})(window);
