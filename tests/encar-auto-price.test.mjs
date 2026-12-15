import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { onRequest as price } from '../functions/api/encar-auto-price.js';
import { onRequest as lookup } from '../functions/api/encar.js';

// The legacy clients can still send stale bodies. Never parse them or use
// provider bindings, even if a request would hang during body consumption.
for (const [route, handler] of [['encar', lookup], ['encar-auto-price', price]]) {
  test(route + ': reject stale requests without touching input, bindings or providers', { timeout: 3000 }, async t => {
    const touched = [];
    const trap = new Proxy({}, { get(_, prop) { touched.push(String(prop)); throw Error('unexpected dependency'); } });
    t.mock.method(globalThis, 'fetch', () => { touched.push('fetch'); throw Error('unexpected network'); });
    for (const method of ['GET', 'POST']) {
      const request = new Request('https://s-note.example/api/' + route + '?secret=SYNTHETIC_TOKEN', {
        method, headers: { authorization: 'Bearer SYNTHETIC_TOKEN' },
        ...(method === 'POST' ? { body: new ReadableStream(), duplex: 'half' } : {})
      });
      try {
        const response = await handler({ request, env: trap, waitUntil: () => touched.push('waitUntil') });
        assert.equal(response.status, 410);
        assert.match(response.headers.get('cache-control'), /no-store/);
        assert.equal(response.headers.get('location'), null);
        const body = await response.json();
        assert.deepEqual(Object.keys(body).sort(), ['code', 'error', 'ok']);
        assert.equal(body.code, 'LOOKUP_REPLACED');
        assert.equal(body.ok, false);
        assert.doesNotMatch(body.error, /SYNTHETIC_TOKEN/);
        assert.equal(request.bodyUsed, false);
        assert.deepEqual(touched, []);
      } finally { if (request.body && !request.body.locked) await request.body.cancel(); }
    }
  });
}

test('the live UI uses the ID lookup and never loads the retired search or capture client', () => {
  const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
  const client = ['index.html', 'snote-app-core.js', 'snote-app-cloud.js', 'assets/feature-loader.js', 'assets/encar-id.js'].map(read).join('\n');
  assert.match(client, /\/api\/encar-id\b/);
  assert.doesNotMatch(client, /snote-encar-link\.js|\/api\/encar(?:-auto-price)?(?:[?'"#\s]|$)/);
});
