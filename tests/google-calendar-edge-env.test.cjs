'use strict';
// Execute the actual Edge entrypoint against source modules and synthetic
// runtime env/fetch. No generated bundle, real keys, Google calls or DB are used.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { stripTypeScriptTypes } = require('node:module');
const BASE = 'https://synthetic-project.supabase.co';
const OWNER = '11111111-1111-4111-8111-111111111111';
const SESSION = '33333333-3333-4333-8333-333333333333';
const COMPANY = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PUBLIC = 'sb_publishable_synthetic_edge';
const SERVICE = 'sb_secret_synthetic_edge';
const WORKER = 'synthetic-worker-proof-for-entrypoint-only';
const root = path.resolve(__dirname, '..');
let sequence = 0;
const token = () => [Buffer.from('{"alg":"synthetic"}').toString('base64url'), Buffer.from(JSON.stringify({ sub: OWNER, role: 'authenticated', session_id: SESSION, exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url'), 'syntheticsignature'].join('.');
const json = value => new Response(JSON.stringify(value), { headers: { 'Content-Type': 'application/json' } });
async function entry(env, run) {
  const globals = ['Deno', 'EdgeRuntime', 'fetch'].map(name => [name, Object.hasOwn(globalThis, name), globalThis[name]]), calls = [];
  let handler;
  globalThis.Deno = { env: { get: name => env[name] }, serve: value => { handler = value; } };
  globalThis.EdgeRuntime = { waitUntil: () => assert.fail('An empty worker must not schedule Google work') };
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    assert(String(url).startsWith(BASE + '/'));
    if (String(url).endsWith('/auth/v1/user')) return json({ id: OWNER });
    if (String(url).endsWith('/snote_google_calendar_v1')) return json({ companyId: COMPANY, ownerId: OWNER, actorRole: 'dealer', connection: null });
    assert(String(url).endsWith('/snote_google_calendar_worker_v1'));
    assert.equal(JSON.parse(init.body).p_action, 'claim_jobs');
    return json({ jobs: [] });
  };
  try {
    let source = fs.readFileSync(path.join(root, 'supabase/functions/google-calendar-sync/index.ts'), 'utf8');
    for (const name of ['google-calendar-runtime', 'google-calendar-repository']) source = source.replace(`'./generated/${name}.mjs'`, JSON.stringify(pathToFileURL(path.join(root, 'functions/_shared', name + '.mjs')).href));
    const js = stripTypeScriptTypes(source) + '\n// synthetic entry case ' + (++sequence);
    await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
    assert.equal(typeof handler, 'function');
    await run(handler, calls);
  } finally {
    for (const [name, existed, value] of globals) { if (existed) globalThis[name] = value; else delete globalThis[name]; }
  }
}
const environment = overrides => ({
  SUPABASE_URL: BASE,
  SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ default: PUBLIC }),
  SUPABASE_SECRET_KEYS: JSON.stringify({ default: SERVICE }),
  GOOGLE_CALENDAR_CLIENT_ID: 'synthetic.apps.googleusercontent.com',
  GOOGLE_CALENDAR_CLIENT_SECRET: 'synthetic-google-client-secret-only',
  GOOGLE_CALENDAR_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  GOOGLE_CALENDAR_WORKER_SECRET: WORKER,
  ...overrides
});
const workerRequest = () => new Request(BASE + '/functions/v1/google-calendar-sync/worker', { method: 'POST', headers: { 'X-Snote-Calendar-Worker': WORKER } });

test('actual Edge entrypoint resolves modern env and preserves server-only versus user JWT headers', async () => {
  await entry(environment(), async (handler, calls) => {
    const worker = await handler(workerRequest());
    assert.equal(worker.status, 200);
    assert.equal((await worker.json()).claimed, 0);
    assert.equal(new Headers(calls[0].init.headers).get('apikey'), SERVICE);
    assert.equal(new Headers(calls[0].init.headers).has('Authorization'), false);
    const jwt = token();
    const response = await handler(new Request(BASE + '/functions/v1/google-calendar-sync/api', { method: 'POST', headers: { Origin: 'https://s-note.kr', 'X-Snote-Public-Origin': 'https://s-note.kr', Authorization: 'Bearer ' + jwt, 'Content-Type': 'application/json' }, body: JSON.stringify({ companyId: COMPANY, action: 'status' }) }));
    assert.equal(response.status, 200);
    const body = await response.text();
    assert.equal(JSON.parse(body).userId, OWNER);
    for (const call of calls.slice(1)) {
      assert.equal(new Headers(call.init.headers).get('apikey'), PUBLIC);
      assert.equal(new Headers(call.init.headers).get('Authorization'), 'Bearer ' + jwt);
    }
    for (const secret of [SERVICE, WORKER, 'synthetic-google-client-secret-only']) assert(!body.includes(secret));
  });
});

test('actual Edge entrypoint keeps present legacy keys without reading malformed unused named keysets', async () => {
  await entry(environment({ SUPABASE_ANON_KEY: 'synthetic-legacy-public', SUPABASE_SERVICE_ROLE_KEY: 'synthetic-legacy-service', SUPABASE_PUBLISHABLE_KEYS: '{invalid', SUPABASE_SECRET_KEYS: '{invalid' }), async (handler, calls) => {
    assert.equal((await handler(workerRequest())).status, 200);
    const headers = new Headers(calls[0].init.headers);
    assert.equal(headers.get('apikey'), 'synthetic-legacy-service');
    assert.equal(headers.get('Authorization'), 'Bearer synthetic-legacy-service');
  });
});

test('actual Edge entrypoint fails closed before any request when named configuration is missing or ambiguous', async () => {
  for (const raw of ['', '{private-invalid', '{"worker":"sb_secret_synthetic_edge"}', '{"default":"sb_secret_first","default":"sb_secret_second"}']) {
    await entry(environment({ SUPABASE_SECRET_KEYS: raw }), async (handler, calls) => {
      const response = await handler(workerRequest());
      assert.equal(response.status, 503);
      const body = await response.text();
      assert.equal(JSON.parse(body).code, 'GOOGLE_SETUP_REQUIRED');
      assert.equal(calls.length, 0);
      for (const secret of [SERVICE, WORKER, 'private-invalid', 'sb_secret_first']) assert(!body.includes(secret));
    });
  }
});
