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
  // Browser-measured opaque artwork bounds, with a one-pixel guard. Source files stay unchanged.
  const artwork = {"aston-martin":[300,68,0,0,300,68],"audi":[640,426,23.75,106.8123167,592.5,211.1260997],"bentley":[640,426,28.75,64.9618768,582.5,295.4516129],"bmw":[2500,2500,0,0,2500,2500],"byd":[640,426,33.75,156.7829912,572.5,112.4340176],"cadillac":[640,426,28.75,93.0703812,582.5,239.2346041],"chevrolet":[2560,1440,127.5,205.0,2337.5,1037.5],"chrysler":[640,426,28.75,164.9032258,582.5,96.1935484],"ferrari":[640,426,203.75,28.7331378,231.25,368.5337243],"ford":[640,426,28.75,103.0645161,582.5,219.8709677],"genesis":[300,105,0,0,300,105],"gmc":[2200,600,96.6796875,68.8172043,2006.640625,460.2150538],"honda":[640,426,38.125,28.7331378,563.125,368.5337243],"hyundai":[253,129,0,0,252.7529297,129],"jaguar":[640,426,28.75,81.202346,582.5,262.9706745],"jeep":[640,426,28.75,94.9442815,582.5,236.111437],"kgm":[2000,450,0,29.3478261,2000,391.3043478],"kia":[2560,640,0,20.0,2560,612.5],"lamborghini":[640,426,158.75,28.7331378,321.25,368.5337243],"land-rover":[2500,1313,0,0,2500,1313],"lexus":[1920,1080,166.875,208.125,1586.25,661.875],"lincoln":[1920,1080,255.0,294.375,1408.125,491.25],"lotus":[1800,1800,147.65625,147.65625,1504.6875,1504.6875],"maserati":[640,426,23.75,91.8211144,592.5,242.3577713],"mclaren":[2560,1440,287.5,575.0,1985.0,290.0],"mercedes-benz":[2500,2500,0,24.4140625,2500,2475.5859375],"mini":[2500,1051,0,0,2500,1051],"peugeot":[640,426,158.75,36.8533724,321.25,352.2932551],"polestar":[1366,768,432.2109375,130.6666667,500.2441406,508.0],"porsche":[512,512,127.5,90.5,257.0,329.5],"renault":[1900,2500,0,0,1900,2500],"rolls-royce":[1475,2500,24.4205298,14.6484375,1428.6009934,2460.9375],"tesla":[2500,2491,0,0,2500,2491],"toyota":[231,150,0.6767578,0.6766917,229.6464844,148.6466165],"volkswagen":[2500,2500,63.4765625,61.0351562,2436.5234375,2434.0820312],"volvo":[640,426,143.75,36.8533724,352.5,352.2932551]};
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
  const px = value => Number(value.toFixed(4)) + 'px';
  function geometry(slug) {
    const bounds = artwork[slug];
    if (!bounds) return {width:22, height:14, left:0, top:0};
    const [width, height, x, y, w, h] = bounds, scale = Math.min(22 / w, 14 / h);
    return {width:width * scale, height:height * scale, left:(22 - w * scale) / 2 - x * scale, top:(14 - h * scale) / 2 - y * scale};
  }
  function frameStyle(slug) {
    const box = geometry(slug);
    return Object.entries(box).map(([key, value]) => '--snote-manufacturer-' + key + ':' + px(value)).join(';');
  }
  function create(make, label = '') {
    const slug = resolve(make, label); if (!slug) return null;
    const frame = document.createElement('span'); frame.className = 'snote-manufacturer-icon-frame';
    frame.dataset.snoteManufacturer = slug; frame.setAttribute('aria-hidden', 'true'); frame.setAttribute('style', frameStyle(slug));
    const image = document.createElement('img'); image.className = 'snote-manufacturer-icon';
    image.src = source(slug); image.alt = ''; image.width = 22; image.height = 14;
    image.setAttribute('aria-hidden', 'true'); image.decoding = 'async'; image.loading = 'lazy';
    frame.append(image); return frame;
  }
  function html(make, label = make) {
    const slug = resolve(make, label), text = escape(label);
    return slug ? '<span class="snote-manufacturer-icon-frame" data-snote-manufacturer="' + slug + '" aria-hidden="true" style="' + frameStyle(slug) + '"><img class="snote-manufacturer-icon" src="' + escape(source(slug)) + '" alt="" width="22" height="14" aria-hidden="true" decoding="async" loading="lazy"></span>' + text : text;
  }
  function manufacturerHtml(make, model = '') {
    const explicit = String(make ?? '').trim(), slug = resolve(explicit, model);
    const label = explicit || (slug ? names[slug][0] : '') || '제조사 미입력';
    return html(explicit || (slug ? names[slug][0] : ''), label);
  }
  function setLabel(node, make, label = make) {
    if (!(node instanceof Element)) return;
    const value = String(label ?? ''), slug = resolve(make, value), image = node.querySelector(':scope > .snote-manufacturer-icon-frame > .snote-manufacturer-icon');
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
      const box = geometry(slug);
      select.style.setProperty('--snote-manufacturer-size', px(box.width) + ' ' + px(box.height));
      select.style.setProperty('--snote-manufacturer-position', px(8 + box.left) + ' calc(50% + ' + px(box.top + box.height / 2 - 7) + ')');
    } else {
      for (const key of ['image', 'position', 'size', 'repeat']) select.style.removeProperty('--snote-manufacturer-original-' + key);
      select.style.removeProperty('--snote-manufacturer-image');
      select.style.removeProperty('--snote-manufacturer-size');
      select.style.removeProperty('--snote-manufacturer-position');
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
