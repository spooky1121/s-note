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
    volvo: ['볼보', 'Volvo'],
    nissan: ['닛산', 'Nissan'],
    infiniti: ['인피니티', 'Infiniti'],
    'citroen-ds': ['시트로엥/DS', '시트로엥', 'Citroen-DS', 'Citroen', 'Citroën'],
    dodge: ['닷지', 'Dodge'],
    mazda: ['마쯔다', '마쓰다', 'Mazda'],
    smart: ['스마트', 'Smart'],
    fiat: ['피아트', 'Fiat'],
    mitsubishi: ['미쯔비시', '미쓰비시', 'Mitsubishi'],
    saab: ['사브', 'Saab'],
    pontiac: ['폰티악', 'Pontiac'],
    suzuki: ['스즈키', 'Suzuki'],
    subaru: ['스바루', 'Subaru'],
    acura: ['어큐라', '애큐라', 'Acura'],
    daihatsu: ['다이하쯔', '다이하츠', 'Daihatsu'],
    'alfa-romeo': ['알파 로메오', 'Alfa Romeo'],
    opel: ['오펠', 'Opel'],
    mitsuoka: ['미쯔오까', '미쯔오카', '미쓰오카', '미츠오카', 'Mitsuoka'],
    hummer: ['험머', '허머', 'Hummer'],
    'dongfeng-sokon': ['동풍소콘', 'DFSK', 'Dongfeng Sokon'],
    oldsmobile: ['올즈모빌', 'Oldsmobile', 'Oldsmoblie'],
    mercury: ['머큐리', 'Mercury'],
    saturn: ['새턴', 'Saturn'],
    scion: ['사이언', 'Scion'],
    maybach: ['마이바흐', 'Maybach'],
    shineray: ['신위안', 'Xin yuan', 'Xinyuan', 'Shineray'],
    buick: ['뷰익', 'Buick'],
    koenigsegg: ['코닉세그', 'Koenigsegg'],
    pagani: ['파가니', 'Pagani'],
    isuzu: ['이스즈', 'Isuzu'],
    'mg-rover': ['MG로버', 'MG Rover'],
    bugatti: ['부가티', 'Bugatti'],
    'baic-yinxiang': ['북기은상', 'Baic Yinxiang'],
    zeekr: ['지커', 'Zeekr'],
    joylong: ['조이롱', 'Joylong'],
    ineos: ['이네오스', 'Ineos'],
    geely: ['지리', 'Geely'],
    foton: ['포톤', 'FOTON']
  };
  // Versioned local originals keep existing open clients paired with their original geometry.
  const files = {"cadillac":["vector/cadillac.svg","2.272"],"ferrari":["vector/ferrari.svg","2.272"],"ford":["vector/ford.svg","2.272"],"honda":["honda.png","2.269"],"jeep":["vector/jeep.svg","2.272"],"peugeot":["peugeot.png","2.269"],"polestar":["vector/polestar.svg","2.272"],"porsche":["porsche.svg","2.270"],"tesla":["tesla.svg","2.269"],"toyota":["toyota.svg","2.269"],"volkswagen":["volkswagen.svg","2.269"],"jaguar":["vector/jaguar.svg","2.272"],"aston-martin":["aston-martin.svg","2.269"],"audi":["vector/audi.svg","2.272"],"renault":["renault.svg","2.269"],"bentley":["vector/bentley.svg","2.272"],"mercedes-benz":["mercedes-benz.svg","2.269"],"bmw":["bmw.svg","2.269"],"byd":["vector/byd.svg","2.272"],"chevrolet":["vector/chevrolet.svg","2.272"],"chrysler":["vector/chrysler.svg","2.272"],"genesis":["vector/genesis.svg","2.272"],"gmc":["vector/gmc.svg","2.272"],"hyundai":["hyundai.svg","2.269"],"kgm":["kgm.png","2.269"],"kia":["vector/kia.svg","2.272"],"lamborghini":["vector/lamborghini.svg","2.272"],"land-rover":["land-rover.svg","2.269"],"lexus":["vector/lexus.svg","2.272"],"lincoln":["vector/lincoln.svg","2.272"],"lotus":["lotus.png","2.269"],"maserati":["vector/maserati.svg","2.272"],"mclaren":["vector/mclaren.svg","2.272"],"mini":["mini.svg","2.269"],"rolls-royce":["rolls-royce.svg","2.269"],"volvo":["vector/volvo.svg","2.272"],"nissan":["nissan.png","2.340"],"infiniti":["infiniti.png","2.340"],"citroen-ds":["citroen-ds.png","2.340"],"dodge":["dodge.png","2.340"],"mazda":["mazda.png","2.340"],"smart":["smart.png","2.340"],"fiat":["fiat.png","2.340"],"mitsubishi":["mitsubishi.png","2.340"],"saab":["saab.png","2.340"],"pontiac":["pontiac.png","2.340"],"suzuki":["suzuki.png","2.340"],"subaru":["subaru.png","2.340"],"acura":["acura.png","2.340"],"daihatsu":["daihatsu.png","2.340"],"alfa-romeo":["alfa-romeo.png","2.340"],"opel":["opel.png","2.340"],"mitsuoka":["mitsuoka.png","2.340"],"hummer":["hummer.png","2.340"],"dongfeng-sokon":["dongfeng-sokon.png","2.340"],"oldsmobile":["oldsmobile.png","2.340"],"mercury":["mercury.png","2.340"],"saturn":["saturn.png","2.340"],"scion":["scion.png","2.340"],"maybach":["maybach.png","2.340"],"shineray":["shineray.png","2.340"],"buick":["buick.png","2.340"],"koenigsegg":["koenigsegg.png","2.340"],"pagani":["pagani.png","2.340"],"isuzu":["isuzu.png","2.340"],"mg-rover":["mg-rover.png","2.340"],"bugatti":["bugatti.png","2.340"],"baic-yinxiang":["baic-yinxiang.png","2.340"],"zeekr":["zeekr.png","2.340"],"joylong":["joylong.png","2.340"],"ineos":["ineos.png","2.340"],"geely":["geely.png","2.340"],"foton":["foton.png","2.340"]};
  // Browser-measured opaque artwork bounds, with a one-pixel guard. Source files stay unchanged.
  const artwork = {"cadillac":[512,512,49.5,186.0,413.5,158.5],"ferrari":[1333,2500,0,0,1333,2500],"ford":[512,512,27.5,173.5,457.0,165.5],"honda":[640,426,38.125,28.7331378,563.125,368.5337243],"jeep":[512,512,49.5,173.5,413.0,166.0],"peugeot":[640,426,158.75,36.8533724,321.25,352.2932551],"polestar":[512,512,48.5,45.5,415.5,421.5],"porsche":[512,512,127.5,90.5,257.0,329.5],"tesla":[2500,2491,0,0,2500,2491],"toyota":[231,150,0.6767578,0.6766917,229.6464844,148.6466165],"volkswagen":[2500,2500,63.4765625,61.0351562,2436.5234375,2434.0820312],"jaguar":[512,512,67.5,179.5,376.5,152.5],"aston-martin":[300,68,0,0,300,68],"audi":[512,512,34.0,179.5,444.5,154.0],"renault":[1900,2500,0,0,1900,2500],"bentley":[512,512,53.5,190.5,405.5,130.5],"mercedes-benz":[2500,2500,0,24.4140625,2500,2475.5859375],"bmw":[2500,2500,0,0,2500,2500],"byd":[2500,481,0,0,2500,481],"chevrolet":[300,65,0,0,300,65],"chrysler":[512,512,0,235.5,512,41.0],"genesis":[512,512,49.5,211.5,413.0,88.5],"gmc":[300,68,0,0,300,68],"hyundai":[253,129,0,0,252.7529297,129],"kgm":[2000,450,0,29.3478261,2000,391.3043478],"kia":[512,512,57.5,209.5,398.0,94.0],"lamborghini":[512,512,122.5,105.5,268.0,301.0],"land-rover":[2500,1313,0,0,2500,1313],"lexus":[512,512,49.0,104.5,413.5,303.0],"lincoln":[512,512,191.0,44.5,129.5,424.0],"lotus":[1800,1800,147.65625,147.65625,1504.6875,1504.6875],"maserati":[300,122,0,0,300,122],"mclaren":[300,43,0,0,299.4140625,43],"mini":[2500,1051,0,0,2500,1051],"rolls-royce":[1475,2500,24.4205298,14.6484375,1428.6009934,2460.9375],"volvo":[512,512,77.0,77.5,357.5,357.0],"nissan":[220,140,53,23,139,113],"infiniti":[220,140,32,36,165,83],"citroen-ds":[220,140,21,27,180,105],"dodge":[220,140,13,63,196,31],"mazda":[220,140,36,21,152,115],"smart":[220,140,55,27,110,104],"fiat":[220,140,47,19,122,121],"mitsubishi":[220,140,39,19,138,115],"saab":[220,140,21,59,191,46],"pontiac":[220,140,81,22,64,118],"suzuki":[220,140,52,24,118,114],"subaru":[220,140,18,36,182,91],"acura":[220,140,17,31,188,99],"daihatsu":[220,140,20,50,179,68],"alfa-romeo":[220,140,46,23,124,117],"opel":[220,140,30,24,153,116],"mitsuoka":[220,140,61,17,111,111],"hummer":[220,140,17,62,195,20],"dongfeng-sokon":[220,140,52,19,117,111],"oldsmobile":[220,140,15,33,186,85],"mercury":[220,140,48,16,123,118],"saturn":[220,140,53,19,113,109],"scion":[220,140,25,18,166,113],"maybach":[220,140,31,18,155,114],"shineray":[220,140,24,41,189,57],"buick":[220,140,53,10,119,116],"koenigsegg":[220,140,38,10,144,121],"pagani":[220,140,14,19,191,101],"isuzu":[220,140,14,51,193,34],"mg-rover":[220,140,18,13,184,111],"bugatti":[220,140,19,25,179,88],"baic-yinxiang":[220,140,58,9,104,116],"zeekr":[220,140,60,11,112,110],"joylong":[220,140,33,13,160,108],"ineos":[220,140,24,42,177,48],"geely":[220,140,19,38,180,55],"foton":[220,140,50,8,121,117]};
  const normalize = value => String(value ?? '').normalize('NFKC').trim().toLocaleLowerCase('ko-KR').replace(/[\s()\-_/·]+/g, '');
  const aliases = new Map(Object.entries(names).flatMap(([slug, values]) => [slug, ...values].map(value => [normalize(value), slug])));
  const prefixes = Object.entries(names).flatMap(([slug, values]) => values.map(value => [value.normalize('NFKC').toLocaleLowerCase('ko-KR'), slug])).sort((a, b) => b[0].length - a[0].length);
  const selector = '#new-make,#detail-make,select[data-snote-manufacturer-select]';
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
  const source = slug => new URL(files[slug][0] + '?v=' + files[slug][1], base).href;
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
  function html(make, label = make, display = label) {
    const slug = resolve(make, label), text = escape(display);
    return slug ? '<span class="snote-manufacturer-icon-frame" data-snote-manufacturer="' + slug + '" aria-hidden="true" style="' + frameStyle(slug) + '"><img class="snote-manufacturer-icon" src="' + escape(source(slug)) + '" alt="" width="22" height="14" aria-hidden="true" decoding="async" loading="lazy"></span>' + text : text;
  }
  // Keep the original model for lookups, search and details. Remove only one
  // complete make prefix, since a generation can itself start with a brand.
  function formatListName(model, make) {
    const title = String(model ?? '').trim();
    const explicit = String(make ?? '').trim();
    const key = normalize(explicit), expected = aliases.get(key);
    const folded = title.toLowerCase();
    const match = (prefix, slug) => {
      if (!folded.startsWith(prefix)) return '';
      const rest = title.slice(prefix.length);
      if (!/^[\s·/|:_–—-]/u.test(rest) &&
          !(explicit && (/^\d/u.test(rest) || (/[가-힣]$/u.test(prefix) && /^[A-Z]/u.test(rest))))) return '';
      if (explicit && key !== normalize(prefix) && (!expected || expected !== slug)) return '';
      const short = rest.replace(/^[\s·/|:_–—-]+/u, '');
      return /[\p{L}\p{N}]/u.test(short) ? short : '';
    };
    // Longest first handles multi-word makes such as Land Rover and Renault Korea.
    for (const [prefix, slug] of prefixes) {
      const short = match(prefix, slug);
      if (short) return short;
    }
    return (explicit && match(explicit.toLowerCase(), expected)) || title;
  }
  function listCarName(car) {
    return formatListName(car.model, car.make || car.brand || car.manufacturer || car.taxonomyCatalogRef?.make);
  }
  function listHtml(car, separateMake = false) {
    const label = listCarName(car);
    return separateMake ? escape(label) : html(car.make || car.brand || car.manufacturer, car.model, label);
  }
  window.SnoteVehicleListName = Object.freeze({format: formatListName, car: listCarName, html: listHtml});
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
      for (const [key, value] of Object.entries(box)) select.style.setProperty('--snote-manufacturer-control-' + key, px(value));
    } else {
      for (const key of ['image', 'position', 'size', 'repeat']) select.style.removeProperty('--snote-manufacturer-original-' + key);
      select.style.removeProperty('--snote-manufacturer-image');
      select.style.removeProperty('--snote-manufacturer-size');
      select.style.removeProperty('--snote-manufacturer-position');
      for (const key of ['width', 'height', 'left', 'top']) select.style.removeProperty('--snote-manufacturer-control-' + key);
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
