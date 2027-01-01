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

  function normalize(items, editing = false) {
    if (!Array.isArray(items) || (editing && (!items.length || items.length > 5))) throw Error('items');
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
        if (editing) throw Error('duplicate');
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
        return [{title, url:url.href, source, day:kst(Date.parse(publishedAt)).slice(0, 10)}];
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

  // Only shipped photos may load. No publisher thumbnails, remote metadata or
  // tenant-controlled paths are fetched when the dashboard opens.
  const themes = [
    [/자율주행|로보택시|무인차/, 'autonomous'],
    [/겨울|폭설|결빙|타이어|살얼음|빙판|스노우/, 'winter'],
    [/전기차|전기자동차|배터리|충전|전동화|\bEV\b/i, 'charging'],
    [/정비|점검|성능|리콜|수리|검사|결함|사고/, 'inspection'],
    [/세금|세제|세율|취득세|자동차세|금융|할부|보험|지원금|보조금|법률/, 'finance'],
    [/생산|공장|제조|수출|산업|업계/, 'factory'],
    [/시세|가격|중고차|매매|판매/, 'market'],
    [/계약|구매|출고|인도|명의|이전|인수/, 'keys'],
    [/운전|주행|시승|도로|교통|여행/, 'drive']
  ];
  function photosFor(rows) {
    const used = new Set(rows.filter(row => featured.includes(row)).map(row => row.photo));
    const neutral = ['drive', 'market', 'keys', 'inspection', 'factory'];
    return rows.map(row => {
      if (featured.includes(row)) return row.photo;
      const subject = row.title.replace(/\s/g, '');
      const match = value => themes.find(([pattern, id]) => !used.has(id) && pattern.test(value))?.[1];
      const photo = match(subject) || match(row.category || '') || neutral.find(id => !used.has(id));
      used.add(photo);
      return photo;
    });
  }

  function tileFace(target, item, photo) {
    const media = node('span', 'media'), img = document.createElement('img');
    img.alt = '';
    img.width = 506;
    img.height = 334;
    img.setAttribute('loading', 'lazy');
    img.setAttribute('decoding', 'async');
    img.setAttribute('referrerpolicy', 'no-referrer');
    img.src = '/assets/news/' + photo + '.webp';
    media.append(img);
    if (item.category) media.append(node('span', 'category', '[' + item.category + ']'));
    const copy = node('span', 'copy'), title = node('span', 'title', item.title);
    title.title = item.title;
    const meta = node('span', 'meta'), source = node('span', 'source', item.source);
    const badge = node('span', 'badge', Array.from(item.source)[0].toUpperCase());
    badge.setAttribute('aria-hidden', 'true');
    badge.dataset.tone = Array.from(item.source).reduce((sum, ch) => sum + ch.codePointAt(0), 0) % 6;
    source.title = item.source;
    const day = item.day || item.publishedAt;
    const date = node('time', 'date');
    date.dateTime = day;
    date.title = day;
    date.append(node('span', 'year', day.slice(0, 4) + '.'), day.slice(5).replace('-', '.'));
    meta.append(badge, source, date);
    copy.append(title, meta);
    target.append(media, copy);
  }

  function tiles(card, articles, feed) {
    const list = node('div', 'list'), photos = photosFor(articles);
    list.dataset.size = articles.length;
    if (feed) list.dataset.newsSource = feed;
    articles.forEach((item, i) => {
      if (!feed) return list.append(headline(item, photos[i]));
      const row = node('div', 'column'), link = sourceLink(item.url);
      link.setAttribute('aria-label', item.title + ' · ' + item.source + ' · ' + item.day + ' · 새 창');
      tileFace(link, item, photos[i]);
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
    const credit = node('div', 'credit');
    credit.append(node('span', 'caption', 'AI 생성 대표 이미지'));
    card.append(list, credit);
    return credit;
  }

  function publicHeadlines(c, card) {
    const live = c.data?.columns?.length;
    if (c.data?.status === 'provider-stale') card.append(errorBox(c.data.syndicated ?
      '갱신이 지연되어 이전 기사를 표시합니다.' : '갱신이 지연되어 이전 칼럼을 표시합니다.'));
    const attribution = live ? (c.data.syndicated ? '국토교통부 소식 · 주요 기사' : '네이버 뉴스 · 자동차 칼럼') : '주요 기사';
    card.querySelector('h2').after(node('span', 'updated', attribution + (c.busy ? ' · 최신 소식 확인 중' : '')));
    const articles = live ? c.data.columns.slice() : featured;
    if (live && c.data.syndicated && articles.length < 5) {
      articles.push(...featured.slice(0, 5 - articles.length));
      articles.sort((a,b) => b.day.localeCompare(a.day));
    }
    const credit = tiles(card, articles, live ? (c.data.syndicated ? 'rss' : 'naver') : 'featured');
    if (!live && !c.busy && !c.failed) {
      const note = node('div', 'updated');
      if (c.context.canEdit) note.textContent = c.data.status === 'unconfigured' ?
        '네이버 뉴스 검색이 설정되지 않았습니다. ' : c.data.status === 'provider-error' ?
        '네이버 자동차 칼럼을 불러오지 못했습니다. ' : '상사 뉴스는 뉴스 관리에서 게시할 수 있습니다. ';
      note.append(sourceLink('https://search.naver.com/search.naver?where=news&query=' + encodeURIComponent('자동차'), '자동차 뉴스 더 보기 ↗'));
      credit.prepend(note);
    }
  }

  function headline(item, photo) {
    const row = node('details', 'item'), summary = node('summary', 'headline');
    if (photo) {
      tileFace(summary, item, photo);
    } else {
      // The editor's text-only briefing preview stays independent of the board.
      const category = node('span', 'category', '[' + item.category + ']');
      category.dataset.category = item.category;
      const title = node('span', 'title', item.title);
      title.title = item.title;
      const meta = node('span', 'meta'), date = node('time', 'date', item.publishedAt.replaceAll('-', '.'));
      date.dateTime = item.publishedAt;
      meta.append(node('span', 'source', item.source), date);
      summary.append(category, title, meta);
    }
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

  function editor(c, index) {
    const item = c.data.items[index];
    const form = node('form', 'form');
    form.autocomplete = 'off';
    form.setAttribute('aria-label', item ? '뉴스 수정' : '뉴스 추가');
    function field(name, label, type = 'text', options) {
      const wrap = node('label', 'field', label);
      const input = node(options ? 'select' : type === 'textarea' ? 'textarea' : 'input');
      input.name = name;
      input.required = true;
      if (options) {
        for (const option of options) input.append(node('option', null, option));
        input.setAttribute('aria-label', label);
      } else if (type !== 'textarea') input.type = type;
      if (limits[name]) input.maxLength = limits[name];
      input.value = item ? item[name] : options?.[0] || '';
      wrap.append(input);
      form.append(wrap);
      return input;
    }
    field('title', '제목');
    const category = field('category', '분류', null, categories);
    field('lawStatus', '법령 상태', null, statuses);
    field('source', '출처');
    const day = field('publishedAt', '보도일', 'date');
    if (!item) {
      day.value = kst(Date.now()).slice(0, 10);
      category.value = '업계';
    }
    field('url', '원문 주소', 'url').placeholder = 'https://';
    field('summary', '직접 작성한 요약 (최대 500자)', 'textarea').placeholder = '기사 전문을 복사하지 말고 핵심 내용을 직접 요약해 주세요.';
    const message = errorBox(), actions = node('div', 'actions');
    actions.append(button(c, 'cancel', '취소', () => paint(c, 'manage')), button(c, 'save', '저장'));
    form.append(message, actions);
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (!current(c) || !c.context.canEdit || c.busy || !c.host.contains(form)) return;
      const items = c.data.items.slice();
      items[index] = Object.fromEntries(new FormData(form));
      try {
        const normalized = normalize(items, true);
        void save(c, normalized, message);
      } catch (error) {
        message.textContent = error.message === 'duplicate' ? '같은 제목이나 원문 주소가 이미 있습니다.'
          : error.message === 'url' ? '공개된 원문의 HTTPS 주소를 입력해 주세요.'
          : '분류와 날짜를 확인하고 모든 항목을 태그 없이 입력해 주세요.';
      }
    });
    return form;
  }

  // Import is local until the administrator has read the proposed list and
  // explicitly chosen to replace the current edition. Ignore upstream timestamps.
  function briefing(c, card) {
    const form = node('div', 'form');
    const label = node('label', 'field', '오전 11시 브리핑에서 직접 작성한 요약과 출처를 JSON으로 붙여넣으세요.');
    const input = node('textarea');
    input.autocomplete = 'off';
    input.maxLength = 32768;
    input.placeholder = '{"items":[{"title":"…","category":"업계","summary":"…","source":"…","url":"https://…","publishedAt":"YYYY-MM-DD","lawStatus":"해당 없음"}]}';
    label.append(input);
    const status = errorBox('1~5건을 확인한 뒤 현재 뉴스 목록을 교체합니다.');
    const actions = node('div', 'actions');
    const preview = node('div', 'list');
    const cancel = button(c, 'cancel', '취소', () => paint(c, 'manage'));
    const review = button(c, 'review', '목록 확인', () => {
      let rows;
      try {
        const data = JSON.parse(input.value);
        rows = normalize(Array.isArray(data) ? data : data.items, true);
      } catch (error) {
        status.textContent = error.message === 'duplicate' ? '같은 제목이나 원문 주소가 이미 있습니다.'
          : '브리핑 형식과 필수 항목, 기사 수를 확인해 주세요.';
        return;
      }
      input.readOnly = true;
      status.textContent = '기존 ' + c.data.items.length + '건을 아래 ' + rows.length + '건으로 교체합니다. 제목을 눌러 요약을 확인하세요.';
      preview.replaceChildren(...rows.map(row => headline(row)));
      const back = button(c, 'back', '다시 작성', () => {
        preview.replaceChildren();
        input.readOnly = false;
        status.textContent = '수정 후 목록을 다시 확인해 주세요.';
        actions.replaceChildren(cancel, review);
        input.focus();
      });
      actions.replaceChildren(cancel, back, button(c, 'save', '목록 교체 및 저장', () => save(c, rows, status)));
    });
    actions.append(cancel, review);
    form.append(label, status);
    card.append(form, preview, actions);
  }

  function manager(c, card) {
    const items = c.data.items;
    for (const [index, item] of items.entries()) {
      const row = node('div', 'edit-row');
      row.append(node('span', 'edit-title', '[' + item.category + '] ' + item.title),
        button(c, 'edit', '수정', () => paint(c, 'edit', index)));
      if (items.length > 1) row.append(button(c, 'remove', '삭제', () => paint(c, 'remove', index)));
      card.append(row);
    }
    const actions = node('div', 'actions');
    actions.append(node('span', 'count', items.length + ' / 5건'));
    actions.append(button(c, 'briefing', '브리핑 가져오기', () => paint(c, 'briefing')));
    if (items.length < 5) actions.append(button(c, 'add', '뉴스 추가', () => paint(c, 'edit', items.length)));
    card.append(actions);
  }

  function paint(c, mode = 'read', index) {
    if (!current(c)) return;
    const card = node('section', 'card'), head = node('header', 'head');
    c.card = card;
    c.mode = mode;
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
    if (mode === 'edit') {
      card.append(editor(c, index));
    } else if (mode === 'briefing') {
      briefing(c, card);
    } else if (mode === 'remove') {
      const message = errorBox('‘' + items[index].title + '’ 뉴스를 삭제할까요?');
      const actions = node('div', 'actions');
      actions.append(button(c, 'cancel', '취소', () => paint(c, 'manage')),
        button(c, 'confirm-remove', '삭제 확인', () => save(c, items.filter((_, i) => i !== index), message)));
      card.append(message, actions);
    } else if (mode === 'manage') {
      head.append(button(c, 'close', '관리 닫기', () => paint(c)));
      manager(c, card);
    } else {
      if (c.failed) {
        const message = errorBox(populated ? '상사 뉴스를 갱신하지 못해 이전 목록을 표시합니다.' : '상사 뉴스를 불러오지 못했습니다.');
        message.append(button(c, 'retry', '다시 불러오기', () => load(c)));
        card.append(message);
      } else if (!c.busy) {
        head.append(button(c, 'refresh', '새로고침', () => load(c)));
        if (c.context.canEdit === true) head.append(button(c, 'manage', '뉴스 관리', () => paint(c, 'manage')));
      }
      if (!items.length && (!c.failed || populated || c.feedOffline)) publicHeadlines(c, card);
      if (items.length) tiles(card, items);
    }
    c.host.replaceChildren(card);
    if (mode === 'edit') card.querySelector('input').focus();
    if (mode === 'briefing') card.querySelector('textarea').focus();
    if (mode === 'manage' || mode === 'remove') card.querySelector('button').focus();
  }

  async function save(c, items, message) {
    if (!current(c) || c.context.canEdit !== true || c.busy || c.conflict || !c.host.contains(message)) return;
    c.busy = true;
    c.host.setAttribute('aria-busy', 'true');
    const controls = c.card.querySelectorAll('input, textarea, select, button');
    controls.forEach(el => { el.disabled = true; });
    message.textContent = '저장 중입니다.';
    try {
      const result = await root.snoteCarNewsBridge.save(c.context, {updatedAt: c.data.updatedAt, items});
      if (!current(c)) return;
      const data = response(result);
      if (!data.updatedAt || data.items.length !== items.length) throw Error('save');
      accept(c, data);
      c.busy = false;
      paint(c);
      c.card.querySelector('button')?.focus();
    } catch (error) {
      if (!current(c)) return;
      c.busy = false;
      c.host.setAttribute('aria-busy', 'false');
      if (error?.status === 401 || error?.status === 403) {
        forget(c);
        c.data = null;
        c.failed = true;
        paint(c);
      } else if (error?.status === 409) {
        forget(c);
        c.conflict = true;
        c.card.querySelectorAll('input,textarea').forEach(field => {
          field.disabled = false;
          field.readOnly = true;
        });
        message.textContent = '다른 관리자가 뉴스를 변경했습니다. 입력한 내용을 복사한 뒤 최신 목록에서 다시 수정해 주세요.';
        message.append(button(c, 'retry', '최신 목록 불러오기', () => load(c)));
      } else {
        controls.forEach(el => { el.disabled = false; });
        message.textContent = error?.status === 400 ? '뉴스 항목과 원문 주소를 확인해 주세요.' : '저장하지 못했습니다. 잠시 후 다시 시도해 주세요.';
      }
    }
  }

  async function load(c) {
    c.busy = true;
    c.failed = false;
    c.feedOffline = false;
    c.conflict = false;
    paint(c);
    try {
      const result = await root.snoteCarNewsBridge.read(c.context);
      if (!current(c)) return;
      accept(c, response(result));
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
    if (c.busy && c.mode !== 'read') forget(c);
    clear(c.host);
  }

  function schedule(c) {
    c.busy = true;
    c.timer = root.setTimeout(() => {
      if (!current(c)) { c.busy = false; c.readAt = 0; return; }
      if (!c.data) cached(c);
      const age = Date.now() - c.readAt;
      if (c.data && age >= 0 && age < ttl) {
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
      // Preserve a pending read or draft across unrelated same-scope dashboard redraws.
      if (active.card && !host.contains(active.card)) {
        host.dataset.carNewsState = active.host.dataset.carNewsState;
        host.setAttribute('aria-busy', String(active.busy));
        host.replaceChildren(active.card);
      }
      if (active.host !== host) clear(active.host);
      active.host = host;
      const age = Date.now() - active.readAt;
      if (!active.busy && !active.failed && active.mode === 'read' && (!active.data || age < 0 || age >= ttl)) schedule(active);
      return true;
    }
    reset();
    const c = active = {context, host, cacheKey: 'snote.car-news.v1.' + context.cacheKey, busy: true, mode: 'read'};
    if (!current(c)) { reset(); return false; }
    schedule(c);
    return true;
  }

  root.addEventListener('online', () => {
    const c = active;
    if (c && !c.busy && c.mode === 'read' && current(c) &&
        (c.failed || ['provider-error', 'provider-stale'].includes(c.data?.status))) void load(c);
  });
  root.SnoteCarNews = Object.freeze({mount, reset});
})(window);
