'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { JSDOM } = require('./encar/node_modules/jsdom');
const source = fs.readFileSync(path.join(__dirname, '../assets/manufacturer-icons.js'), 'utf8');
const additionalBrands = [
  ['닛산','Nissan','nissan'], ['인피니티','Infiniti','infiniti'], ['시트로엥/DS','Citroen-DS','citroen-ds'],
  ['닷지','Dodge','dodge'], ['마쯔다','Mazda','mazda'], ['스마트','Smart','smart'], ['피아트','Fiat','fiat'],
  ['미쯔비시','Mitsubishi','mitsubishi'], ['사브','Saab','saab'], ['폰티악','Pontiac','pontiac'],
  ['스즈키','Suzuki','suzuki'], ['스바루','Subaru','subaru'], ['어큐라','Acura','acura'],
  ['다이하쯔','Daihatsu','daihatsu'], ['알파 로메오','Alfa Romeo','alfa-romeo'], ['오펠','Opel','opel'],
  ['미쯔오까','Mitsuoka','mitsuoka'], ['험머','Hummer','hummer'], ['동풍소콘','DFSK','dongfeng-sokon'],
  ['올즈모빌','Oldsmoblie','oldsmobile'], ['머큐리','Mercury','mercury'], ['새턴','Saturn','saturn'],
  ['사이언','Scion','scion'], ['마이바흐','Maybach','maybach'], ['신위안','Xin yuan','shineray'],
  ['뷰익','Buick','buick'], ['코닉세그','Koenigsegg','koenigsegg'], ['파가니','Pagani','pagani'],
  ['이스즈','Isuzu','isuzu'], ['MG로버','MG Rover','mg-rover'], ['부가티','Bugatti','bugatti'],
  ['북기은상','Baic Yinxiang','baic-yinxiang'], ['지커','Zeekr','zeekr'], ['조이롱','Joylong','joylong'],
  ['이네오스','Ineos','ineos'], ['지리','Geely','geely'], ['포톤','FOTON','foton']
];
function fixture(body = '') {
  const dom = new JSDOM('<!doctype html><body>' + body, {url:'https://snote.test/', runScripts:'outside-only'}), w = dom.window;
  const script = w.document.createElement('script'); script.src = 'https://snote.test/assets/manufacturer-icons.js?v=2.269';
  Object.defineProperty(w.document, 'currentScript', {configurable:true, value:script}); w.eval(source);
  w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
  return {w, api:w.SnoteManufacturerIcons, close:() => w.close()};
}
test('manufacturer aliases resolve without changing or guessing explicit unknown names', () => {
  const f = fixture(); try {
    for (const [name, slug] of [['현대자동차','hyundai'], ['Hyundai','hyundai'], ['KG모빌리티(쌍용)','kgm'], ['기아','kia'], ['메르세데스-벤츠','mercedes-benz'], ['Mercedes Benz','mercedes-benz'], ['BMW','bmw'], ['르노삼성','renault']]) assert.equal(f.api.resolve(name), slug);
    assert.equal(f.api.resolve('신규 제조사', 'BMW 320i'), null);
    assert.equal(f.api.resolve('https://outside.test/logo.svg'), null);
    assert.equal(f.api.resolve('__manual__'), null);
  } finally { f.close(); }
});
test('legacy vehicle titles only infer a brand at a complete leading name boundary', () => {
  const f = fixture(); try {
    assert.equal(f.api.resolve('', 'BMW 320i'), 'bmw');
    assert.equal(f.api.resolve('', '현대 쏘나타'), 'hyundai');
    assert.equal(f.api.resolve('', 'BMW320i'), null);
    assert.equal(f.api.resolve('', '포드라 불리는 차량'), null);
    assert.equal(f.api.resolve('', '차량 BMW 320i'), null);
  } finally { f.close(); }
});
test('manufacturer subtitles keep stored names, safely identify legacy titles and distinguish missing data', () => {
  const f = fixture(); try {
    const node = f.w.document.createElement('div');
    for (const [make, model, label, icons] of [
      ['현대자동차', '현대 쏘나타', '현대자동차', 1], ['', 'BMW iX3', 'BMW', 1],
      ['직접 등록 상표', 'BMW iX3', '직접 등록 상표', 0], ['', '알 수 없는 차명', '제조사 미입력', 0]
    ]) {
      node.innerHTML = f.api.manufacturerHtml(make, model);
      assert.equal(node.textContent, label); assert.equal(node.querySelectorAll('img').length, icons);
    }
    node.innerHTML = f.api.manufacturerHtml('포르쉐', '포르쉐 911');
    assert.match(node.querySelector('img').src, /\/porsche\.svg\?v=2\.270$/);
  } finally { f.close(); }
});
test('HTML labels keep literal text and local decorative artwork with a fixed slot', () => {
  const f = fixture(); try {
    const label = '현대 <script>alert(1)</script> & "차량"', host = f.w.document.createElement('div');
    host.innerHTML = f.api.html('현대', label);
    assert.equal(host.textContent, label); assert.equal(host.querySelector('script'), null);
    const frame = host.querySelector('.snote-manufacturer-icon-frame'), image = host.querySelector('img'); assert(frame); assert(image);
    assert.equal(frame.getAttribute('aria-hidden'), 'true'); assert.equal(image.parentElement, frame);
    assert.equal(new URL(image.src).origin, 'https://snote.test'); assert.match(new URL(image.src).pathname, /^\/assets\/manufacturers\/hyundai\.(svg|png)$/);
    assert.equal(image.alt, ''); assert.equal(image.getAttribute('aria-hidden'), 'true'); assert.equal(image.width, 22); assert.equal(image.height, 14); assert.equal(image.getAttribute('loading'), 'lazy');
    host.innerHTML = f.api.html('없는 제조사', '<unknown>'); assert.equal(host.textContent, '<unknown>'); assert.equal(host.querySelector('img'), null);
  } finally { f.close(); }
});
test('all 36 measured artworks fit and center inside the same slot without changing their proportions', () => {
  const f = fixture(); try {
    const assets = JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/manufacturers/sources.json'), 'utf8')).assets;
    assert.equal(assets.length, 36);
    for (const asset of assets) {
      const frame = f.api.create(asset.slug), bounds = asset.displayBounds;
      assert(frame, asset.slug); assert.equal(frame.dataset.snoteManufacturer, asset.slug);
      const imageUrl = new URL(frame.querySelector('img').src);
      assert.equal(imageUrl.pathname, '/assets/manufacturers/' + asset.filename, asset.slug + ' uses its reviewed original');
      assert.equal(imageUrl.searchParams.get('v'), asset.cacheVersion, asset.slug + ' keeps artwork and geometry cache versions paired');
      assert(fs.existsSync(path.join(__dirname, '../assets/manufacturers', asset.filename)), asset.slug + ' is bundled locally');
      const w = parseFloat(frame.style.getPropertyValue('--snote-manufacturer-width')), h = parseFloat(frame.style.getPropertyValue('--snote-manufacturer-height'));
      const left = parseFloat(frame.style.getPropertyValue('--snote-manufacturer-left')), top = parseFloat(frame.style.getPropertyValue('--snote-manufacturer-top'));
      assert(Math.abs(w / bounds.nativeWidth - h / bounds.nativeHeight) < .00001, asset.slug + ' keeps source ratio');
      const painted = {x:left + bounds.normalized.x * w, y:top + bounds.normalized.y * h, w:bounds.normalized.width * w, h:bounds.normalized.height * h};
      assert(painted.x >= -.01 && painted.y >= -.01 && painted.x + painted.w <= 22.01 && painted.y + painted.h <= 14.01, asset.slug + ' stays inside its frame');
      assert(Math.abs(painted.x + painted.w / 2 - 11) < .01 && Math.abs(painted.y + painted.h / 2 - 7) < .01, asset.slug + ' is centered');
      assert(Math.abs(painted.w - 22) < .01 || Math.abs(painted.h - 14) < .01, asset.slug + ' fills its limiting dimension');
    }
  } finally { f.close(); }
});
test('all active named catalog manufacturers resolve while generic labels remain undecorated', () => {
  const f = fixture(); try {
    const catalog = JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/vehicle-catalog.json'), 'utf8'));
    const names = [...new Set(catalog.records.map(row => row.manufacturer_value))];
    assert.equal(names.length, 77);
    const generic = new Set(['기타 수입차', '기타 제조사']);
    for (const name of names) {
      assert.equal(Boolean(f.api.resolve(name)), !generic.has(name), name);
      const node = f.w.document.createElement('div'); node.innerHTML = f.api.manufacturerHtml(name);
      assert.equal(node.textContent, name, name + ' keeps the stored manufacturer label');
    }
  } finally { f.close(); }
});
test('new manufacturer aliases retain source spellings without making unknown explicit names guesses', () => {
  const f = fixture(); try {
    assert.equal(additionalBrands.length, 37);
    for (const [name, english, slug] of additionalBrands) {
      assert.equal(f.api.resolve(name), slug, name);
      assert.equal(f.api.resolve(english), slug, english);
      assert.equal(f.api.resolve('', name + ' 테스트 차량'), slug);
      assert.equal(f.api.resolve('직접 입력 상표', name + ' 테스트 차량'), null);
    }
    for (const [name, slug] of [['Oldsmobile','oldsmobile'], ['마쓰다','mazda'], ['미쓰비시','mitsubishi'], ['다이하츠','daihatsu'], ['미츠오카','mitsuoka'], ['허머','hummer'], ['Shineray','shineray'], ['Citroën','citroen-ds']]) assert.equal(f.api.resolve(name), slug);
  } finally { f.close(); }
});
// Decode only the bounded, non-interlaced 8-bit RGBA PNGs used by these emblems.
function readEmblemPng(filename) {
  const png = fs.readFileSync(filename);
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(png.toString('ascii', 12, 16), 'IHDR');
  assert.equal(png.readUInt32BE(16), 220); assert.equal(png.readUInt32BE(20), 140);
  assert.deepEqual([...png.subarray(24, 29)], [8, 6, 0, 0, 0]);
  const chunks = [];
  for (let offset = 8; offset < png.length;) {
    const length = png.readUInt32BE(offset), type = png.toString('ascii', offset + 4, offset + 8);
    assert(offset + 12 + length <= png.length);
    if (type === 'IDAT') chunks.push(png.subarray(offset + 8, offset + 8 + length));
    offset += length + 12;
  }
  const raw = require('node:zlib').inflateSync(Buffer.concat(chunks), {maxOutputLength:140 * 881});
  assert.equal(raw.length, 140 * 881);
  const pixels = Buffer.alloc(220 * 140 * 4), paeth = (a, b, c) => {
    const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  for (let y = 0; y < 140; y++) {
    const filter = raw[y * 881]; assert(filter <= 4);
    for (let x = 0; x < 880; x++) {
      const i = y * 880 + x, a = x >= 4 ? pixels[i - 4] : 0, b = y ? pixels[i - 880] : 0, c = y && x >= 4 ? pixels[i - 884] : 0;
      pixels[i] = raw[y * 881 + 1 + x] + [0, a, b, Math.floor((a + b) / 2), paeth(a, b, c)][filter];
    }
  }
  return pixels;
}
test('37 additional emblems are real transparent local PNGs, centered in unchanged lazy image slots', () => {
  const f = fixture(); try {
    assert.equal(f.w.document.querySelectorAll('img').length, 0, 'registering the registry does not create or preload images');
    for (const [name, , slug] of additionalBrands) {
      const frame = f.api.create(name), image = frame.querySelector('img'), url = new URL(image.src);
      assert.equal(url.origin, 'https://snote.test'); assert.equal(url.pathname, '/assets/manufacturers/' + slug + '.png');
      assert.equal(url.search, '?v=2.340'); assert.equal(image.loading, 'lazy');
      assert.equal(image.width, 22); assert.equal(image.height, 14); assert.equal(image.alt, '');
      const pixels = readEmblemPng(path.join(__dirname, '../assets/manufacturers', slug + '.png'));
      let transparent = 0, opaque = 0, minX = 220, minY = 140, maxX = -1, maxY = -1;
      for (let y = 0; y < 140; y++) for (let x = 0; x < 220; x++) {
        const alpha = pixels[(y * 220 + x) * 4 + 3];
        if (alpha === 0) transparent++;
        if (alpha > 127) { opaque++; minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
      }
      assert(transparent > 220 * 140 / 4 && opaque > 100, slug + ' has transparent background and visible artwork');
      const width = parseFloat(frame.style.getPropertyValue('--snote-manufacturer-width')), height = parseFloat(frame.style.getPropertyValue('--snote-manufacturer-height'));
      const left = parseFloat(frame.style.getPropertyValue('--snote-manufacturer-left')), top = parseFloat(frame.style.getPropertyValue('--snote-manufacturer-top'));
      assert(Math.abs(width / 220 - height / 140) < .00001, slug + ' keeps its source aspect ratio');
      const box = {x:left + minX * width / 220, y:top + minY * height / 140, w:(maxX - minX + 1) * width / 220, h:(maxY - minY + 1) * height / 140};
      assert(box.x >= -.01 && box.y >= -.01 && box.x + box.w <= 22.01 && box.y + box.h <= 14.01, slug + ' opaque artwork fits the fixed frame');
      assert(Math.abs(box.x + box.w / 2 - 11) < .3 && Math.abs(box.y + box.h / 2 - 7) < .3, slug + ' opaque artwork is centered');
      assert(22 - box.w < .6 || 14 - box.h < .6, slug + ' uses the available frame rather than its transparent margin');
    }
    assert.equal(f.w.document.querySelectorAll('img').length, 0, 'unused detached artwork is not inserted into the page');
  } finally { f.close(); }
});
test('both entry points load the expanded registry version without changing the stylesheet version', () => {
  for (const [file, cssVersion] of [['index.html','2.316'], ['operator.html','2.271']]) {
    const html = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
    assert.equal((html.match(/assets\/manufacturer-icons\.js\?v=2\.397/g) || []).length, 1, file);
    assert(html.includes('assets/manufacturer-icons.css?v=' + cssVersion), file);
  }
});
test('refreshing a heading keeps one icon and replaces stale brand artwork safely', () => {
  const f = fixture('<h2 id="title"></h2>'); try {
    const node = f.w.document.getElementById('title');
    f.api.setLabel(node, 'BMW', 'BMW 320i'); const original = node.firstChild;
    for (let i=0; i<10; i++) f.api.setLabel(node, 'BMW', 'BMW 320i');
    assert.equal(node.firstChild, original); assert.equal(node.querySelectorAll('img').length, 1);
    f.api.setLabel(node, '기아', '기아 K5'); assert.equal(node.textContent, '기아 K5'); assert.notEqual(node.firstChild, original); assert.equal(node.querySelectorAll('img').length, 1);
    f.api.setLabel(node, '미등록 제조사', '<직접 입력>'); assert.equal(node.textContent, '<직접 입력>'); assert.equal(node.querySelectorAll('img').length, 0); assert.equal(node.querySelector('직접'), null);
  } finally { f.close(); }
});
test('selected manufacturer decoration preserves native value, required state and change events', () => {
  const f = fixture('<select id="new-make" required style="background-image:url(/arrow.svg)"><option value="">선택</option><option value="현대">현대</option><option value="__manual__">직접 입력</option></select>'); try {
    const select = f.w.document.getElementById('new-make'); let changes = 0; select.addEventListener('change', () => changes++);
    select.value = '현대'; f.api.refreshSelect(select);
    assert.equal(select.value, '현대'); assert.equal(select.required, true); assert.equal(changes, 0); assert.equal(select.options.length, 3);
    assert(select.classList.contains('snote-manufacturer-select')); assert.match(select.style.getPropertyValue('--snote-manufacturer-original-image'), /arrow.svg/);
    select.value = '__manual__'; select.dispatchEvent(new f.w.Event('change', {bubbles:true}));
    assert.equal(changes, 1); assert.equal(select.value, '__manual__'); assert.equal(select.classList.contains('snote-manufacturer-select'), false);
    assert.equal(select.style.getPropertyValue('--snote-manufacturer-image'), ''); assert.match(select.style.backgroundImage, /arrow.svg/);
    assert.equal(select.style.getPropertyValue('--snote-manufacturer-size'), ''); assert.equal(select.style.getPropertyValue('--snote-manufacturer-position'), '');
  } finally { f.close(); }
});
test('shared menu decoration is limited to manufacturer choices and remains idempotent', async () => {
  const f = fixture('<select id="new-make"><option>BMW</option></select><select id="other"><option>BMW</option></select><div id="host"></div>'); try {
    const d=f.w.document; f.w.SnoteDropdownMenu={current:d.getElementById('new-make')};
    d.getElementById('host').innerHTML='<div id="snote-dropdown-menu"><div id="snote-dropdown-list"><div class="snote-dropdown-option"><span>BMW</span><span></span></div><div class="snote-dropdown-option"><span>직접 입력</span><span></span></div></div></div>';
    await new Promise(resolve=>setTimeout(resolve, 10));
    assert.equal(d.querySelectorAll('#snote-dropdown-list img').length, 1); assert.equal(d.querySelector('.snote-dropdown-option>span').textContent, 'BMW');
    d.querySelector('#snote-dropdown-list').append(d.createElement('span')); await new Promise(resolve=>setTimeout(resolve, 10));
    assert.equal(d.querySelectorAll('#snote-dropdown-list img').length, 1);
    f.w.SnoteDropdownMenu.current=d.getElementById('other'); d.querySelector('#snote-dropdown-list').innerHTML='<div class="snote-dropdown-option"><span>BMW</span><span></span></div>';
    await new Promise(resolve=>setTimeout(resolve, 10)); assert.equal(d.querySelectorAll('#snote-dropdown-list img').length, 0);
    const frame=f.api.create('기아'); d.body.append(frame); const image=frame.querySelector('img'); image.dispatchEvent(new f.w.Event('error'));
    assert.equal(image.style.visibility, 'hidden'); assert.equal(image.width, 22); assert.equal(image.height, 14);
  } finally { f.close(); }
});
test('operator and shared vehicle make inputs retain values and read-only guards while updating their artwork', async () => {
  const f = fixture('<input id="unrelated" name="make" value="BMW"><div id="host"></div>'); try {
    const d=f.w.document;
    d.getElementById('host').innerHTML='<form id="operator-vehicle-form"><input name="make" value="BMW"></form><form class="vehicle-sharing-editor"><input name="make" value="현대" readonly></form>';
    await new Promise(resolve=>setTimeout(resolve, 10));
    const operator=d.querySelector('#operator-vehicle-form input'), shared=d.querySelector('.vehicle-sharing-editor input');
    assert(operator.classList.contains('snote-manufacturer-input')); assert(shared.classList.contains('snote-manufacturer-input'));
    assert.equal(operator.value, 'BMW'); assert.equal(shared.value, '현대'); assert.equal(shared.readOnly, true);
    assert.equal(d.getElementById('unrelated').classList.contains('snote-manufacturer-input'), false);
    operator.value='토요타'; operator.dispatchEvent(new f.w.Event('input', {bubbles:true}));
    assert.equal(operator.value, '토요타'); assert.match(operator.style.getPropertyValue('--snote-manufacturer-image'), /toyota\.svg/);
    operator.value='신규 제조사'; operator.dispatchEvent(new f.w.Event('input', {bubbles:true}));
    assert.equal(operator.value, '신규 제조사'); assert.equal(operator.classList.contains('snote-manufacturer-input'), false); assert.equal(shared.readOnly, true);
  } finally { f.close(); }
});
test('vehicle list titles omit one matching make and preserve the model and trim', () => {
 const f=fixture();
 try {
  const {format,car,html}=f.w.SnoteVehicleListName;
  for(const [raw,make,expected] of [
   ['기아 더 뉴 카니발 4세대 9인승','기아','더 뉴 카니발 4세대 9인승'],
   ['제네시스 GV80','제네시스','GV80'],['제네시스 쿠페','현대','제네시스 쿠페'],
   ['현대 제네시스 DH','현대','제네시스 DH'],['폴스타 폴스타 2','폴스타','폴스타 2'],
   ['메르세데스-벤츠 E-클래스 W213','벤츠','E-클래스 W213'],
   ['Mercedes Benz C 200','벤츠','C 200'],['BMW 520d',null,'520d'],
   ['KG모빌리티(쌍용) 토레스','KG 모빌리티','토레스'],
   ['쉐보레(GM대우) 스파크','쉐보레','스파크'],['기아K5','기아','K5'],
   ['Land Rover · 디펜더',null,'디펜더'],['현대자동차  쏘나타',null,'쏘나타'],
   ['기타 수입차 가상 모델','기타 수입차','가상 모델'],['테슬라 모델 Y',null,'모델 Y'],
   ['더 뉴 그랜저','현대','더 뉴 그랜저'],['미니밴 L',null,'미니밴 L'],
   ['현대','현대','현대'],['기아 -','기아','기아 -'],['BMWX5',null,'BMWX5'],
   ['뉴 모델 현대',null,'뉴 모델 현대'],['',null,'']
  ])assert.equal(format(raw,make),expected,raw);
  const row=Object.freeze({model:'기아 K5 <b>GT</b>'});
  assert.equal(car(row),'K5 <b>GT</b>');
  assert.equal(html(row,true),'K5 &lt;b&gt;GT&lt;/b&gt;');
  assert.match(html(row),/data-snote-manufacturer="kia"/);
  assert.match(f.api.html('기아',row.model),/기아 K5/);
  assert.equal(row.model,'기아 K5 <b>GT</b>');
 }finally{f.close();}
});
