/* Local manufacturer artwork is presentation only; vehicle names and saved values stay unchanged. */
(() => {
  'use strict';
  if (window.SnoteManufacturerIcons) return;
  const base = new URL('manufacturers/', document.currentScript.src);
  const names = {
    'aston-martin': ['애스턴마틴', '애스턴 마틴', '애스톤마틴', 'Aston Martin'],
    audi: ['아우디', 'Audi'],
    bentley: ['벤틀리', 'Bentley'],
    bmw: ['BMW', '비엠더블유'],
    byd: ['BYD', '비야디'],
    cadillac: ['캐딜락', 'Cadillac'],
    chevrolet: ['쉐보레', '쉐보레(GM대우)', 'Chevrolet'],
    chrysler: ['크라이슬러', 'Chrysler'],
    ferrari: ['페라리', 'Ferrari'],
    ford: ['포드', 'Ford'],
    genesis: ['제네시스', 'Genesis'],
    gmc: ['GMC'],
    honda: ['혼다', 'Honda'],
    hyundai: ['현대', '현대자동차', 'Hyundai'],
    jaguar: ['재규어', 'Jaguar'],
    jeep: ['지프', 'Jeep'],
    kgm: ['KGM', 'KG모빌리티', 'KG 모빌리티', 'KG Mobility', '쌍용', 'KG모빌리티(쌍용)', '쌍용/KG모빌리티'],
    kia: ['기아', '기아자동차', 'Kia'],
    lamborghini: ['람보르기니', 'Lamborghini'],
    'land-rover': ['랜드로버', 'Land Rover'],
    lexus: ['렉서스', 'Lexus'],
    lincoln: ['링컨', 'Lincoln'],
    lotus: ['로터스', 'Lotus'],
    maserati: ['마세라티', 'Maserati'],
    mclaren: ['맥라렌', 'McLaren'],
    'mercedes-benz': ['벤츠', '메르세데스벤츠', '메르세데스-벤츠', '메르세데스 벤츠', 'Mercedes-Benz', 'Mercedes Benz'],
    mini: ['미니', 'MINI'],
    peugeot: ['푸조', 'Peugeot'],
    polestar: ['폴스타', 'Polestar'],
    porsche: ['포르쉐', 'Porsche'],
    renault: ['르노', '르노코리아', '르노삼성', '르노코리아(삼성)', 'Renault', 'Renault Korea'],
    'rolls-royce': ['롤스로이스', '롤스 로이스', 'Rolls-Royce', 'Rolls Royce'],
    tesla: ['테슬라', 'Tesla'],
    toyota: ['토요타', '도요타', 'Toyota'],
    volkswagen: ['폭스바겐', 'Volkswagen', 'VW'],
    volvo: ['볼보', 'Volvo']
  };
  // Extensions follow the unmodified, locally bundled source files.
  const extensions = {"audi": "png", "bentley": "png", "byd": "png", "cadillac": "png", "chevrolet": "png", "chrysler": "png", "ferrari": "png", "ford": "png", "gmc": "png", "honda": "png", "jaguar": "png", "jeep": "png", "kgm": "png", "kia": "png", "lamborghini": "png", "lexus": "png", "lincoln": "png", "lotus": "png", "maserati": "png", "mclaren": "png", "peugeot": "png", "polestar": "png", "volvo": "png"};
  const normalize = value => String(value ?? '').normalize('NFKC').trim().toLocaleLowerCase('ko-KR').replace(/[\s()\-_/·]+/g, '');
  const aliases = new Map(Object.entries(names).flatMap(([slug, values]) => [slug, ...values].map(value => [normalize(value), slug])));
  const prefixes = Object.entries(names).flatMap(([slug, values]) => values.map(value => [value.normalize('NFKC').toLocaleLowerCase('ko-KR'), slug])).sort((a, b) => b[0].length - a[0].length);
  const selector = '#new-make,#detail-make,#snote-encar-taxonomy-probe-manufacturer,select[data-snote-manufacturer-select]';
  const inputSelector = '#operator-vehicle-form input[name="make"],.vehicle-sharing-editor input[name="make"]';
  const controlSelector = selector + ',' + inputSelector;
  const originalStyles = new WeakMap();
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]));
  function resolve(make, label = '') {
    const explicit = String(make ?? '').trim();
    if (explicit) return aliases.get(normalize(explicit)) || null;
    const title = String(label ?? '').normalize('NFKC').trim().toLocaleLowerCase('ko-KR');
    for (const [prefix, slug] of prefixes) {
      if (title === prefix || title.startsWith(prefix) && /^[\s·/\-(]/.test(title.slice(prefix.length))) return slug;
    }
    return null;
  }
  const source = slug => new URL(slug + '.' + (extensions[slug] || 'svg') + '?v=' + (slug === 'porsche' ? '2.270' : '2.269'), base).href;
  function create(make, label = '') {
    const slug = resolve(make, label); if (!slug) return null;
    const image = document.createElement('img'); image.className = 'snote-manufacturer-icon';
    image.src = source(slug); image.alt = ''; image.width = 22; image.height = 14;
    image.setAttribute('aria-hidden', 'true'); image.decoding = 'async'; image.loading = 'lazy';
    return image;
  }
  function html(make, label = make) {
    const slug = resolve(make, label), text = escape(label);
    return slug ? '<img class="snote-manufacturer-icon" src="' + escape(source(slug)) + '" alt="" width="22" height="14" aria-hidden="true" decoding="async" loading="lazy">' + text : text;
  }
  function manufacturerHtml(make, model = '') {
    const explicit = String(make ?? '').trim(), slug = resolve(explicit, model);
    const label = explicit || (slug ? names[slug][0] : '') || '제조사 미입력';
    return html(explicit || (slug ? names[slug][0] : ''), label);
  }
  function setLabel(node, make, label = make) {
    if (!(node instanceof Element)) return;
    const value = String(label ?? ''), slug = resolve(make, value), image = node.querySelector(':scope > .snote-manufacturer-icon');
    if (node.textContent === value && (slug ? image?.getAttribute('src') === source(slug) && node.childNodes.length === 2 : !image)) return;
    const next = create(make, value);
    node.replaceChildren(...(next ? [next] : []), document.createTextNode(value));
  }
  function refreshSelect(select) {
    const native = select instanceof HTMLSelectElement && select.matches(selector);
    const input = select instanceof HTMLInputElement && select.matches(inputSelector);
    if (!native && !input) return;
    const slug = resolve(select.value);
    if (slug && !originalStyles.has(select)) {
      const style = getComputedStyle(select);
      originalStyles.set(select, {image:style.backgroundImage, position:style.backgroundPosition, size:style.backgroundSize, repeat:style.backgroundRepeat});
    }
    if (slug) {
      for (const [key, value] of Object.entries(originalStyles.get(select))) select.style.setProperty('--snote-manufacturer-original-' + key, value);
      select.style.setProperty('--snote-manufacturer-image', 'url("' + source(slug) + '")');
    } else {
      for (const key of ['image', 'position', 'size', 'repeat']) select.style.removeProperty('--snote-manufacturer-original-' + key);
      select.style.removeProperty('--snote-manufacturer-image');
    }
    select.classList.toggle(native ? 'snote-manufacturer-select' : 'snote-manufacturer-input', !!slug);
  }
  function decorateOptions() {
    const select = window.SnoteDropdownMenu?.current;
    if (!(select instanceof HTMLSelectElement) || !select.matches(selector)) return;
    for (const option of document.querySelectorAll('#snote-dropdown-list .snote-dropdown-option')) {
      const label = option.firstElementChild;
      if (label) setLabel(label, label.textContent, label.textContent);
    }
  }
  let queued = false;
  const pending = new Set();
  function schedule() {
    if (queued) return; queued = true;
    queueMicrotask(() => { queued = false; for (const select of pending) if (select.isConnected) refreshSelect(select); pending.clear(); decorateOptions(); });
  }
  function inspect(scope) {
    if (!(scope instanceof Element)) return;
    if (scope.matches(controlSelector)) pending.add(scope);
    for (const select of scope.querySelectorAll(controlSelector)) pending.add(select);
  }
  function start() {
    document.querySelectorAll(controlSelector).forEach(refreshSelect);
    new MutationObserver(records => {
      let relevant = false;
      for (const record of records) {
        const select = record.target instanceof Element ? record.target.closest(controlSelector) : null;
        if (select) { pending.add(select); relevant = true; }
        if (record.target instanceof Element && record.target.closest('#snote-dropdown-list')) relevant = true;
        for (const added of record.addedNodes) {
          const before = pending.size; inspect(added); if (pending.size !== before) relevant = true;
          if (added instanceof Element && (added.id === 'snote-dropdown-menu' || added.id === 'snote-dropdown-list')) relevant = true;
        }
      }
      if (relevant) schedule();
    }).observe(document.documentElement, {childList:true, subtree:true});
    for (const name of ['input', 'change']) document.addEventListener(name, event => refreshSelect(event.target));
    document.addEventListener('error', event => {
      const image = event.target;
      if (image instanceof HTMLImageElement && image.classList.contains('snote-manufacturer-icon')) image.style.visibility = 'hidden';
    }, true);
  }
  window.SnoteManufacturerIcons = Object.freeze({resolve, create, html, manufacturerHtml, setLabel, refreshSelect});
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, {once:true}); else start();
})();
