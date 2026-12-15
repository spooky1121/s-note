'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const fs = require('node:fs'), path = require('node:path');
const source = fs.readFileSync(path.resolve(__dirname, '../../snote-app-core.js'), 'utf8');
const start = source.indexOf('function snote239EncarIcon(');
const end = source.indexOf('function snote202InventoryAge(', start);
assert.ok(start >= 0 && end > start);
const url = 'https://fem.encar.com/cars/detail/43123456?listAdvType=share&adnm=mo_detail_url';

function fixture(t) {
  const { window: w } = new JSDOM('<main></main>', { runScripts: 'outside-only' });
  t.after(() => w.close());
  const car = { id: 'car" data-wrong="1', model: '가상 <img> 차량', status: '판매중' };
  const record = { url };
  const bridge = {
    context: (id, entry) => id === car.id && entry === 'list' ? car : null,
    saved: ctx => ctx === car && record, current: ctx => ctx === car
  };
  const notices = [];
  Object.assign(w, {
    isPurchaseListRoute: () => true, snoteEncarIdBridge: bridge, snoteEncarSavedAdvertisement: () => record,
    snote161ActionIcon: () => '', toast: text => notices.push(text),
    esc: value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')
  });
  w.eval(source.slice(start, end));
  const main = w.document.querySelector('main');
  main.innerHTML = w.snote239EncarIcon(car);
  const link = main.querySelector('a');
  function activate(type = 'click') {
    const event = new w.Event(type, { cancelable: true, bubbles: true });
    let allowed;
    link.addEventListener(type, e => { allowed = w.snote145OpenEncarId(e, link.dataset.encarIdCar); }, { once: true });
    link.dispatchEvent(event);
    assert.equal(event.defaultPrevented, !allowed);
    return allowed;
  }
  return { w, car, bridge, link, notices, activate };
}

test('only a current saved listing opens, with a safe target and escaped vehicle attributes', t => {
  const { w, car, link, activate } = fixture(t);
  assert.equal(link.dataset.encarIdCar, car.id);
  assert.equal(link.hasAttribute('data-wrong'), false);
  assert.equal(link.querySelector('img'), null);
  assert.equal(link.href, url);
  assert.equal(link.target, '_blank');
  assert.equal(link.rel, 'noopener noreferrer');
  for (const event of ['click', 'auxclick', 'contextmenu']) assert.equal(activate(event), true);
  assert.equal(w.snote239EncarIcon({ ...car, status: '판매완료' }), '');
  w.snoteEncarSavedAdvertisement = () => null;
  assert.equal(w.snote239EncarIcon(car), '');
});

for (const fault of ['stale', 'missing', 'replaced', 'error']) {
  test('cancel native activation after a ' + fault + ' listing context', t => {
    const { bridge, link, activate, notices } = fixture(t);
    if (fault === 'stale') bridge.current = () => false;
    if (fault === 'missing') bridge.saved = () => null;
    if (fault === 'replaced') link.href = 'https://example.invalid/changed';
    if (fault === 'error') bridge.context = () => { throw Error('stale context'); };
    assert.equal(activate(), false);
    assert.equal(link.hasAttribute('href'), false);
    assert.equal(link.tabIndex, -1);
    assert.equal(link.getAttribute('aria-disabled'), 'true');
    assert.equal(activate('contextmenu'), false);
    assert.equal(notices.length, 1);
  });
}
