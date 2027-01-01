/* Dashboard news uses only the scoped bridge. Opening the source is a user action. */
(function (root) {
  'use strict';
  if (root.SnoteCarNews) return;
  const categories = ['법률', '세제', '시세', '업계', '리콜'];
  const statuses = ['해당 없음', '검토 중', '입법예고', '공포', '시행 예정', '시행 중', '폐지'];
  const limits = {title: 120, summary: 500, source: 80, url: 2048};
  const tracking = /^(?:utm_.*|fbclid|gclid|msclkid|dclid|igshid|mc_cid|mc_eid|_branch_match_id|_branch_referrer)$/i;
  const ttl = 10 * 60 * 1000;
  // Direct, dated reading links are immediately available even on a first
  // visit. Never treat them as today's feed or copy them into a company file.
  const featured = [
    {photo:'inspection', day:'2027-01-01', source:'서울경제', title:'한국소비자원, 중고차 피해구제 신청 69.8%가 성능·상태 고지와 불일치',
      url:'https://www.sedaily.com/article/20133379'},
    {photo:'market', day:'2026-12-30', source:'뉴스1', title:'케이카 12월 중고차 시세, 국산 2.0%·수입 2.2% 하락',
      url:'https://www.news1.kr/industry/auto-industry/6402600'},
    {photo:'charging', day:'2026-12-29', source:'더드라이브', title:'리본카 조사, 전기차 구매 의향자 81.3%가 중고차도 고려',
      url:'https://thedrive.co.kr/news/newsview.php?ncode=1065591609298805'},
    {photo:'winter', day:'2026-12-22', source:'정책브리핑', title:'겨울철 타이어 공기압과 마모도, 도로 살얼음 확인법',
      url:'https://www.korea.kr/news/reporterView.do?newsId=148977047'},
    {photo:'autonomous', day:'2026-12-17', source:'국토교통부', title:'자율주행차 3천 대 실증과 2028년 로보택시 전환 계획',
      url:'https://www.korea.kr/news/policyNewsView.do?newsId=148978229'}
  ];
  const dayMs = 86400000, offsetMs = 9 * 3600000;
  const dayKey = time => Math.floor((time + offsetMs) / dayMs);
  const kst = time => new Date(time + 9 * 3600000).toISOString();
  let active = null;

  function validDay(day) {
    return typeof day === 'string' && /^\d{4}-\d\d-\d\d$/.test(day) && Number.isFinite(Date.parse(day))
      && new Date(day).toISOString().slice(0, 10) === day;
  }

  function articleURL(value) {
    if (!/^https:\/\/[^/?#@]+(?:[/?#]|$)/i.test(value) || /[\s\\]/.test(value)) throw Error('url');
    let url;
    try { url = new URL(value); } catch { throw Error('url'); }
    const host = url.hostname;
    if (url.username || url.password || url.port || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)
      || /\.(?:local|internal|localhost)$/.test(host)) throw Error('url');
    url.hash = '';
    for (const key of [...url.searchParams.keys()]) if (tracking.test(key)) url.searchParams.delete(key);
    if (url.href.length > limits.url) throw Error('url');
    return url;
  }

  function normalize(items) {
    if (!Array.isArray(items)) throw Error('items');
    const rows = items.map(row => {
      if (!categories.includes(row?.category) || !statuses.includes(row.lawStatus) || !validDay(row.publishedAt)) throw Error('fields');
      const item = {category: row.category, lawStatus: row.lawStatus, publishedAt: row.publishedAt};
      for (const [key, limit] of Object.entries(limits)) {
        if (typeof row[key] !== 'string') throw Error(key);
        const text = key === 'summary' ? row[key].replace(/\r\n/g, '\n') : row[key];
        if (!text.trim() || text.trim().length > limit || /[<>\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\ud800-\udfff]/u.test(text)
          || (key !== 'summary' && text.includes('\n'))) throw Error(key);
        item[key] = text.trim();
      }
      const title = item.title.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
      if (!title) throw Error('title');
      const url = articleURL(item.url);
      item.url = url.href;
      // Keep the publisher's query order and domain in the link. Only compare the normalized form.
      url.hostname = url.hostname.replace(/^www\./, '');
      url.pathname = url.pathname.replace(/\/+$/, '');
      url.searchParams.sort();
      return {item, title, url: url.href};
    });
    rows.sort((a, b) => b.item.publishedAt.localeCompare(a.item.publishedAt));
    const titles = new Set(), urls = new Set(), result = [];
    for (const {item, title, url} of rows) {
      if (titles.has(title) || urls.has(url)) {
        continue;
      }
      titles.add(title);
      urls.add(url);
      result.push(item);
      if (result.length === 5) break;
    }
    return result;
  }

  function publicColumns(rows, syndicated = false) {
    if (!Array.isArray(rows) || rows.length > 5) return [];
    return rows.flatMap(row => {
      try {
        const { title, publishedAt } = row;
        const url = articleURL(row.url);
        if (typeof title !== 'string' || !title.trim() || [...title].length > 180 ||
            /[<>\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(title) ||
            typeof publishedAt !== 'string' || new Date(publishedAt).toISOString() !== publishedAt) return [];
        if (syndicated && (row.publisher !== '국토교통부' ||
            !/^https:\/\/www\.molit\.go\.kr\/USR\/NEWS\/m_71\/dtl\.jsp\?id=\d{1,16}$/.test(url.href))) return [];
        const source = syndicated ? row.publisher : url.hostname.replace(/^www\./, '');
        const navId = !syndicated && typeof row.navId === 'string' && /^\d{3}\.\d{10}$/.test(row.navId) ? row.navId : '';
        return [{title, url:url.href, source, navId, day:kst(Date.parse(publishedAt)).slice(0, 10)}];
      } catch { return []; }
    });
  }

  function response(value) {
    const {updatedAt, items} = value;
    if (updatedAt === null && Array.isArray(items) && !items.length) {
      const headlines = publicColumns(value.headlines, true);
      if (headlines.length) return {updatedAt, items:[], columns:headlines, syndicated:true, status:'ready'};
      const columns = publicColumns(value.columns);
      const status = value.columnsConfigured === false ? 'unconfigured' :
        value.columnsUnavailable === true || (value.columns?.length && !columns.length) ? 'provider-error' :
        columns.length ? 'ready' : 'empty';
      return {updatedAt, items: [], columns: status === 'ready' ? columns : [], status};
    }
    if (typeof updatedAt !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(updatedAt)
      || !validDay(updatedAt.slice(0, 10)) || !Number.isFinite(Date.parse(updatedAt))) throw Error('updatedAt');
    return {updatedAt, items: normalize(items)};
  }

  function current(c, host = c.host) {
    try {
      return active === c && host.isConnected && document.getElementById('snote-car-news') === host
        && root.snoteCarNewsBridge.current(c.context) === true;
    } catch { return false; }
  }

  function cached(c) {
    try {
      const entry = JSON.parse(root.sessionStorage.getItem(c.cacheKey));
      if (!Number.isSafeInteger(entry?.readAt) || entry.readAt > Date.now()) return;
      const data = response(entry.data);
      if (!data.items.length) return;
      c.data = data;
      c.readAt = entry.readAt;
    } catch { /* Invalid or unavailable storage falls through to a bridge read. */ }
  }

  function accept(c, data) {
    if (data.status === 'provider-error' && c.data?.columns?.length) {
      data.columns = c.data.columns;
      data.syndicated = c.data.syndicated;
      data.status = 'provider-stale';
    }
    c.data = data;
    c.readAt = Date.now();
    if (!data.items.length) return forget(c);
    try { root.sessionStorage.setItem(c.cacheKey, JSON.stringify({readAt: c.readAt, data: c.data})); } catch {}
  }

  function forget(c) {
    try { root.sessionStorage.removeItem(c.cacheKey); } catch {}
  }

  const node = (tag, kind, text) => {
    const element = document.createElement(tag);
    if (kind) element.className = 'snote-car-news-' + kind;
    if (text != null) element.textContent = text;
    return element;
  };

  function button(c, action, label, run) {
    const control = node('button', 'button', label);
    control.type = run ? 'button' : 'submit';
    control.dataset.carNewsAction = action;
    if (run) control.addEventListener('click', () => {
      if (current(c) && !c.busy && c.host.contains(control)) run();
    });
    return control;
  }

  function sourceLink(url, text) {
    const link = node('a', 'link', text);
    link.href = url;
    link.rel = 'noopener noreferrer';
    link.referrerPolicy = 'no-referrer';
    link.target = '_blank';
    return link;
  }

  // Only enumerated featured photos and public article IDs can be requested.
  // No company URLs or credentials are sent to a publisher.
  function preview(item) {
    const story = featured.find(row => row.url === item.url);
    if (story) return '/api/news-photo?featured=' + story.photo;
    if (item.navId) return '/api/news-photo?naver=' + item.navId;
    const naver = /^https:\/\/n\.news\.naver\.com\/(?:mnews\/)?article\/(\d{3})\/(\d{10})(?:\?|$)/.exec(item.url);
    if (naver) return '/api/news-photo?naver=' + naver[1] + '.' + naver[2];
    const ministry = /^https:\/\/www\.molit\.go\.kr\/USR\/NEWS\/m_71\/dtl\.jsp\?id=([1-9]\d{7})$/.exec(item.url);
    return ministry ? '/api/news-photo?molit=' + ministry[1] : '';
  }

  function tileFace(target, item) {
    const media = node('span', 'media');
    const url = preview(item);
    if (url) {
      const img = document.createElement('img');
      img.alt = '';
      img.width = 506;
      img.height = 334;
      img.setAttribute('loading', 'lazy');
      img.setAttribute('decoding', 'async');
      img.setAttribute('referrerpolicy', 'no-referrer');
      // A missing or blocked article photo must never imply a different scene.
      img.addEventListener('error', () => {
        img.remove();
        target.dataset.textOnly = '';
      }, {once:true});
      img.src = url;
      media.append(img);
    } else target.dataset.textOnly = '';
    if (item.category) media.append(node('span', 'category', '[' + item.category + ']'));
    const copy = node('span', 'copy'), title = node('span', 'title', item.title);
    title.title = item.title;
    const meta = node('span', 'meta'), source = node('span', 'source', item.source);
    source.title = item.source;
    const day = item.day || item.publishedAt;
    const date = node('time', 'date');
    date.dateTime = day;
    date.title = day;
    date.append(node('span', 'year', day.slice(0, 4) + '.'), day.slice(5).replace('-', '.'));
    meta.append(source, date);
    copy.append(title, meta);
    target.append(media, copy);
  }

  function tiles(card, articles, feed) {
    const list = node('div', 'list');
    list.dataset.size = articles.length;
    if (feed) list.dataset.newsSource = feed;
    articles.forEach(item => {
      if (!feed) return list.append(headline(item));
      const row = node('div', 'column'), link = sourceLink(item.url);
      link.setAttribute('aria-label', item.title + ' · ' + item.source + ' · ' + item.day + ' · 새 창');
      tileFace(link, item);
      row.append(link);
      list.append(row);
    });
    if (articles.length > 1) {
      const nav = node('div', 'nav');
      for (const [step, label] of [[-1, '이전 기사'], [1, '다음 기사']]) {
        const arrow = node('button', 'arrow');
        arrow.type = 'button';
        arrow.setAttribute('aria-label', label);
        arrow.addEventListener('click', () => {
          const distance = list.children[1].offsetLeft - list.children[0].offsetLeft;
          const end = list.scrollWidth - list.clientWidth;
          const next = list.scrollLeft + step * distance;
          list.scrollLeft = step < 0 && list.scrollLeft < 1 ? end :
            step > 0 && list.scrollLeft >= end - 1 ? 0 : next;
        });
        nav.append(arrow);
      }
      card.querySelector('header').append(nav);
    }
    card.dataset.board = '';
    card.append(list);
  }

  function publicHeadlines(c, card) {
    const live = c.data?.columns?.length;
    if (c.data?.status === 'provider-stale') card.append(errorBox(c.data.syndicated ?
      '갱신이 지연되어 이전 기사를 표시합니다.' : '갱신이 지연되어 이전 칼럼을 표시합니다.'));
    const header = card.querySelector('header');
    if (!live && !c.busy && !c.failed) {
      const more = sourceLink('https://search.naver.com/search.naver?where=news&query=' + encodeURIComponent('자동차'), '자동차 뉴스 더 보기 ↗');
      header.querySelector('h2').after(more);
    }
    // Vary the dated reading list on quiet days without changing the
    // publication date, link or original photo associated with a story.
    const start = (dayKey(Date.now()) + 1) % featured.length;
    const reading = featured.slice(start).concat(featured.slice(0, start));
    const articles = live ? c.data.columns.slice() : reading;
    if (live && c.data.syndicated && articles.length < 5) {
      articles.push(...reading.filter(item => !articles.some(a => a.url === item.url)).slice(0, 5 - articles.length));
      articles.sort((a,b) => b.day.localeCompare(a.day));
    }
    tiles(card, articles, live ? (c.data.syndicated ? 'rss' : 'naver') : 'featured');
  }

  function headline(item) {
    const row = node('details', 'item'), summary = node('summary', 'headline');
    tileFace(summary, item);
    const body = node('div', 'body'), footer = node('div', 'footer');
    const link = sourceLink(item.url, '원문 보기 ↗');
    link.setAttribute('aria-label', item.source + ' 원문 보기 · 새 창');
    footer.append(node('span', 'law', '법령 상태 · ' + item.lawStatus), link);
    body.append(node('p', 'summary', item.summary), footer);
    row.append(summary, body);
    return row;
  }

  function errorBox(text) {
    const message = node('p', 'message', text);
    message.setAttribute('role', 'status');
    return message;
  }

  function refreshButton(c) {
    const control = button(c, 'refresh', '', () => load(c));
    control.title = '새로고침';
    control.setAttribute('aria-label', control.title);
    const ns = 'http://www.w3.org/2000/svg';
    const icon = document.createElementNS(ns, 'svg'), path = document.createElementNS(ns, 'path');
    icon.setAttribute('viewBox','0 0 24 24');
    icon.setAttribute('aria-hidden','true');
    path.setAttribute('d','M20 10a8 8 0 1 0-.8 6 M20 4v6h-6');
    icon.append(path);
    control.append(icon);
    return control;
  }

  function paint(c) {
    const focused = c.host.querySelector('[data-car-news-action="refresh"]:focus');
    const card = node('section', 'card'), head = node('header', 'head');
    c.card = card;
    const items = c.data?.items || [];
    const populated = items.length || c.data?.columns?.length;
    c.host.dataset.carNewsState = c.busy ? 'loading' : c.failed ? (populated ? 'stale' : 'error') :
      items.length ? 'ready' : c.data?.status || 'empty';
    c.host.setAttribute('aria-busy', String(c.busy));
    const heading = node('h2', 'heading', items.length ? '오늘의 자동차 뉴스' : '자동차 뉴스');
    heading.id = 'snote-car-news-title';
    card.setAttribute('aria-labelledby', heading.id);
    head.append(heading);
    if (c.data?.updatedAt) {
      const stamp = kst(Date.parse(c.data.updatedAt)).slice(0, 16).replace('T', ' ').replaceAll('-', '.');
      const updated = node('time', 'updated', '마지막 업데이트 ' + stamp + ' KST');
      updated.dateTime = c.data.updatedAt;
      head.append(updated);
    }
    card.append(head);
    if (c.failed) {
      const message = errorBox(populated ? '상사 뉴스를 갱신하지 못해 이전 목록을 표시합니다.' : '상사 뉴스를 불러오지 못했습니다.');
      message.append(button(c, 'retry', '다시 불러오기', () => load(c)));
      card.append(message);
    } else {
      head.append(refreshButton(c));
    }
    if (!items.length && (!c.failed || populated || c.feedOffline)) publicHeadlines(c, card);
    if (items.length) tiles(card, items);
    c.host.replaceChildren(card);
    if (focused) head.querySelector('button')?.focus({preventScroll:true});
  }

  function atMidnight(c) {
    root.clearTimeout(c.midnight);
    const now = Date.now(), day = dayKey(now);
    c.midnight = root.setTimeout(() => {
      if (active !== c) return;
      atMidnight(c);
      // A sleeping tab catches up on the dashboard visibility event.
      if (document.visibilityState !== 'hidden' && !c.busy && current(c) && dayKey(Date.now()) !== day) void load(c);
    }, (day + 1) * dayMs - offsetMs - now);
  }

  function fresh(c) {
    const now = Date.now();
    return c.data && c.readAt <= now && now - c.readAt < ttl && dayKey(c.readAt) === dayKey(now);
  }

  async function load(c) {
    if (!current(c)) return;
    const started = Date.now();
    c.attempt = started;
    c.busy = true;
    c.failed = false;
    c.feedOffline = false;
    paint(c);
    try {
      const result = await root.snoteCarNewsBridge.read(c.context);
      if (!current(c)) return;
      if (dayKey(started) === dayKey(Date.now())) accept(c, response(result));
    } catch (error) {
      if (!current(c)) return;
      if (error?.status === 401 || error?.status === 403) {
        forget(c);
        c.data = null;
      }
      c.feedOffline = error?.status >= 500 || error?.name === 'AbortError' || error?.name === 'TypeError';
      c.failed = true;
    } finally {
      // The dashboard can temporarily disconnect the host while loading.
      // A skipped response must not leave this scope permanently busy.
      c.busy = false;
      if (!current(c)) c.readAt = 0;
      else if (dayKey(started) !== dayKey(Date.now())) {
        c.readAt = 0;
        schedule(c);
      }
    }
    paint(c);
  }

  function clear(host) {
    host.replaceChildren();
    host.removeAttribute('aria-busy');
    delete host.dataset.carNewsState;
  }

  function reset() {
    const c = active;
    active = null;
    if (!c) return;
    root.clearTimeout(c.timer);
    root.clearTimeout(c.midnight);
    clear(c.host);
  }

  function schedule(c) {
    c.busy = true;
    c.timer = root.setTimeout(() => {
      if (!current(c)) { c.busy = false; c.readAt = 0; return; }
      if (!c.data) cached(c);
      if (fresh(c)) {
        c.busy = false;
        paint(c);
      } else void load(c);
    }, 0);
  }

  function mount(host) {
    let context;
    try { context = root.snoteCarNewsBridge?.context(); } catch {}
    if (!context?.key || !context.cacheKey || !host?.isConnected || document.getElementById('snote-car-news') !== host) {
      reset();
      return false;
    }
    if (active && active.context.key === context.key && active.context.cacheKey === context.cacheKey
      && active.context.canEdit === context.canEdit && current(active, host)) {
      // Preserve a pending read across unrelated same-scope dashboard redraws.
      if (active.card && !host.contains(active.card)) {
        host.dataset.carNewsState = active.host.dataset.carNewsState;
        host.setAttribute('aria-busy', String(active.busy));
        host.replaceChildren(active.card);
      }
      if (active.host !== host) clear(active.host);
      active.host = host;
      if (!active.busy && !fresh(active) && (!active.failed || dayKey(active.attempt) !== dayKey(Date.now()))) schedule(active);
      return true;
    }
    reset();
    const c = active = {context, host, cacheKey: 'snote.car-news.v1.' + context.cacheKey, busy: true};
    if (!current(c)) { reset(); return false; }
    atMidnight(c);
    schedule(c);
    return true;
  }

  root.addEventListener('online', () => {
    const c = active;
    if (c && !c.busy && current(c) &&
        (c.failed || ['provider-error', 'provider-stale'].includes(c.data?.status))) void load(c);
  });
  root.SnoteCarNews = Object.freeze({mount, reset});
})(window);
