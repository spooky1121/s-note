// Synthetic tenants, in-memory Storage and the project's committed RLS baseline.
// NODE_PATH=/path/to/sql-deps/node_modules node --test tests/car-news-server.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { onRequest } from '../functions/api/news.json.js';
import { API_OBSERVATION_PATHS, API_POLICIES, inspectAPIRequest } from '../functions/_shared/api-security.js';

const ORIGIN = 'https://s-note.example', PATH = '/api/news.json', JWT = 'synthetic.user.token';
const ENV = { SUPABASE_URL: 'https://synthetic.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'synthetic-pub', SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service' };
const USER = '11111111-1111-4111-8111-111111111111', COMPANY = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', OTHER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const MEMBER = { user_id: USER, company_id: COMPANY, active: true, role: 'admin' };
const KEY = 'zc-vehicle-private/' + COMPANY.replaceAll('-', '') + '/snote-news/news.json';
const STORAGE = '/storage/v1/object/' + KEY;
const ARTICLE = { title: '전기차 세제 안내', category: '세제', source: '가상 기관', summary: '합성 자료입니다.', publishedAt: '2024-02-29', url: 'https://news.example.com/story?a=1&b=2', lawStatus: '시행 예정' };
const EDIT = { updatedAt: null, items: [ARTICLE] };
const FILE = { ...EDIT, updatedAt: '2024-03-01T02:00:00.000Z' };
const MISSING = () => Response.json({ statusCode: '404', error: 'not_found', message: 'Object not found' }, { status: 400 });
const request = ({ body, method = body === undefined ? 'GET' : 'POST', query = '', headers } = {}) => new Request(ORIGIN + PATH + query, {
  method, headers: { Origin: ORIGIN, 'Content-Type': 'application/json', Authorization: 'Bearer ' + JWT, ...headers },
  body: typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body)
});

function server(t) {
  const calls = [], files = new Map();
  const mock = { calls, files, user: { id: USER }, members: [MEMBER] };
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = new URL(input), { method, headers, body } = options;
    calls.push({ url, options });
    if (url.pathname === '/auth/v1/user') return mock.auth?.() || Response.json(mock.user);
    if (url.pathname === '/rest/v1/zc_members') return mock.lookup?.() || Response.json(mock.members);
    const key = url.pathname.slice('/storage/v1/object/'.length);
    if (method === 'GET') {
      if (mock.read) return mock.read();
      return files.has(key) ? Response.json(files.get(key), { headers: { ETag: '"synthetic-version"' } }) : MISSING();
    }
    if (mock.write) return mock.write();
    if (files.has(key) && headers['x-upsert'] !== 'true') return Response.json({ error: 'Duplicate' }, { status: 409 });
    files.set(key, JSON.parse(body));
    return Response.json({ Key: key, Id: 'PRIVATE_STORAGE_ID' });
  });
  t.after(() => {
    for (const { url, options } of calls) {
      assert.equal(url.origin, ENV.SUPABASE_URL);
      assert.equal(options.cache, 'no-store');
      assert.equal(options.redirect, 'manual');
      const storage = url.pathname.startsWith('/storage/v1/object/');
      assert.equal(options.headers.apikey, storage ? ENV.SUPABASE_SERVICE_ROLE_KEY : ENV.SUPABASE_PUBLISHABLE_KEY);
      assert.equal(options.headers.Authorization, 'Bearer ' + (storage ? ENV.SUPABASE_SERVICE_ROLE_KEY : JWT));
      if (storage) {
        assert.match(url.pathname, /^\/storage\/v1\/object\/zc-vehicle-private\/[0-9a-f]{32}\/snote-news\/news\.json$/);
        assert.equal(url.search, '');
      } else {
        assert.equal(options.method, 'GET');
        assert(['/auth/v1/user', '/rest/v1/zc_members'].includes(url.pathname));
        if (url.pathname === '/rest/v1/zc_members') assert.deepEqual(Object.fromEntries(url.searchParams),
          { select: 'user_id,company_id,role,active', user_id: 'eq.' + USER, active: 'eq.true', limit: '2' });
      }
    }
  });
  mock.call = async (options = {}, status = 200) => {
    const response = await onRequest({ request: request(options), env: options.env || ENV });
    const raw = await response.text();
    assert.equal(response.status, status, raw);
    assert.equal(response.headers.get('Cross-Origin-Resource-Policy'), 'same-origin');
    assert.match(response.headers.get('Cache-Control'), /no-store/);
    for (const secret of [USER, COMPANY, OTHER, JWT, ENV.SUPABASE_SERVICE_ROLE_KEY, ENV.SUPABASE_PUBLISHABLE_KEY, 'PRIVATE_', 'zc-vehicle-private']) {
      assert(!raw.includes(secret), raw);
    }
    return JSON.parse(raw);
  };
  return mock;
}

test('middleware and standalone handler enforce method, bearer, same origin and bounded JSON', async t => {
  const s = server(t);
  assert.deepEqual(API_POLICIES[PATH].methods, ['GET', 'POST']);
  assert(!API_OBSERVATION_PATHS.includes(PATH));
  for (const [options, status] of [
    [{ headers: { Authorization: '' } }, 401],
    [{ body: EDIT, headers: { Authorization: 'Bearer forged' } }, 401],
    [{ headers: { 'Sec-Fetch-Site': 'same-site' } }, 403],
    [{ body: EDIT, headers: { Origin: 'https://foreign.invalid' } }, 403],
    [{ method: 'DELETE' }, 405],
    [{ body: EDIT, headers: { 'Content-Type': 'text/plain' } }, 415],
    [{ body: EDIT, headers: { 'Content-Encoding': 'gzip' } }, 415],
    [{ body: EDIT, headers: { 'Content-Length': '32769' } }, 413]
  ]) {
    assert.equal(inspectAPIRequest(request(options)).response.status, status);
    await s.call(options, status);
  }
  await s.call({ query: '?companyId=' + OTHER }, 400);
  await s.call({ env: {} }, 503);
  await s.call({ env: { ...ENV, SUPABASE_URL: 'https://synthetic.supabase.co.foreign.invalid/' } }, 503);
  assert.equal(s.calls.length, 0);
});

test('active dealer, accountant and admin read only their own company through a live membership check', async t => {
  const s = server(t);
  for (const role of ['dealer', 'accountant', 'admin']) {
    s.members = [{ ...MEMBER, role }];
    assert.deepEqual(await s.call(), { updatedAt: null, items: [] });
    if (role !== 'admin') await s.call({ body: EDIT }, 403);
  }
  assert.equal(s.calls.filter(c => c.url.pathname === STORAGE).length, 3);
  assert.equal(s.calls.filter(c => c.url.pathname === '/auth/v1/user').length, 5);
  assert.equal(s.calls.filter(c => c.url.pathname === '/rest/v1/zc_members').length, 5);
  s.files.set(KEY, FILE);
  assert.deepEqual(await s.call(), FILE);
  s.members = [{ ...MEMBER, company_id: OTHER }];
  assert.deepEqual(await s.call(), { updatedAt: null, items: [] });
  assert.equal(s.calls.at(-1).url.pathname, STORAGE.replace(COMPANY.replaceAll('-', ''), OTHER.replaceAll('-', '')));
});

test('invalid Auth, inactive, mismatched or ambiguous membership fail before storage', async t => {
  const s = server(t);
  s.auth = () => Response.json({ detail: 'PRIVATE_INVALID_TOKEN' }, { status: 401 });
  await s.call({}, 401);
  delete s.auth;
  for (const user of [{ id: USER, is_anonymous: true }, { id: USER, banned_until: '9999-01-01T00:00:00Z' }, { id: '../foreign' }]) {
    s.user = user;
    await s.call({ body: EDIT }, 401);
  }
  assert(s.calls.every(c => c.url.pathname === '/auth/v1/user'));
  s.user = { id: USER, user_metadata: { role: 'admin' } };
  for (const members of [[], [MEMBER, MEMBER], [{ ...MEMBER, active: false }], [{ ...MEMBER, user_id: OTHER }],
    [{ ...MEMBER, role: 'operator' }], [{ ...MEMBER, company_id: '../foreign' }], [{ ...MEMBER, company_id: '00000000-0000-0000-0000-000000000000' }]]) {
    s.members = members;
    await s.call({}, 403);
    await s.call({ body: EDIT }, 403);
  }
  assert(!s.calls.some(c => c.url.pathname.startsWith('/storage/')));
});

test('admin creates and replaces a single file using the server timestamp and newest-first articles', async t => {
  const s = server(t);
  const newer = { ...ARTICLE, title: '자동차 리콜', category: '리콜', summary: '첫째 줄\r\n둘째 줄', lawStatus: '해당 없음',
    publishedAt: '2024-03-02', url: 'https://example.org/a?UTM_SOURCE=feed&item=42&fbclid=x#track' };
  const from = Date.now();
  const created = await s.call({ body: { updatedAt: null, items: [ARTICLE, newer] } });
  assert(Date.parse(created.updatedAt) >= from && Date.parse(created.updatedAt) <= Date.now());
  assert.deepEqual(created.items, [{ ...newer, summary: '첫째 줄\n둘째 줄', url: 'https://example.org/a?item=42' }, ARTICLE]);
  assert.deepEqual(s.files.get(KEY), created);
  assert.deepEqual(await s.call(), created);
  const saved = await s.call({ body: { updatedAt: created.updatedAt, items: [ARTICLE] } });
  assert(Date.parse(saved.updatedAt) > Date.parse(created.updatedAt));
  assert.equal(s.files.size, 1);
  assert.deepEqual(s.files.get(KEY), saved);
  await s.call({ body: EDIT }, 409);
  await s.call({ body: created }, 409);
  assert.deepEqual(s.files.get(KEY), saved);
  const writes = s.calls.filter(c => c.options.method === 'POST');
  assert.equal(writes.length, 2);
  assert.deepEqual(writes.map(c => c.options.headers['x-upsert']), ['false', 'true']);
  assert.equal(writes[1].options.headers['If-Match'], '"synthetic-version"');
  assert(writes.every(c => c.options.headers['Content-Type'] === 'application/json'));
});

test('editor rejects empty, malformed, oversize, duplicate or unsafe entries without any storage requests', async t => {
  const s = server(t);
  for (const body of ['{', new Uint8Array([255]), {}, { items: [ARTICLE] }, { ...EDIT, updatedAt: '2024-02-31T00:00:00.000Z' },
    { ...EDIT, companyId: OTHER }, { ...EDIT, items: [] }, { ...EDIT, items: Array(6).fill(ARTICLE) }]) await s.call({ body }, 400);
  for (const fields of [{ title: '' }, { title: '가'.repeat(121) }, { source: 'x'.repeat(81) }, { summary: 'x'.repeat(501) },
    { title: '<script>' }, { source: '한\n국' }, { summary: '\u202etest' }, { url: 'javascript:alert(1)' }, { url: 'http://example.org' },
    { url: 'https://127.0.0.1' }, { url: 'https://intranet.local' }, { url: 'https://foo.example.org:444/' },
    { url: 'https://user:pass@news.example.org/' }, { url: 'https://example.org/' + 'x'.repeat(2048) },
    { category: '기타' }, { lawStatus: '의결' }, { publishedAt: '2023-02-29' }, { publishedAt: '2024-2-9' }, { actor: USER }]) {
    await s.call({ body: { ...EDIT, items: [{ ...ARTICLE, ...fields }] } }, 400);
  }
  for (const duplicate of [{ title: '다른 제목', url: 'https://www.news.example.com/story/?b=2&a=1&gclid=x#here' },
    { title: '전기차, 세제안내!', url: 'https://example.org/b' }]) {
    await s.call({ body: { ...EDIT, items: [ARTICLE, { ...ARTICLE, ...duplicate }] } }, 400);
  }
  await s.call({ body: ' '.repeat(32769) }, 413);
  assert(!s.calls.some(c => c.url.pathname.startsWith('/storage/')));
});

test('stored duplicates keep the newest matching title or URL, without rewriting the file', async t => {
  const s = server(t);
  const newer = { ...ARTICLE, title: '최신 기사', publishedAt: '2024-03-03' };
  s.files.set(KEY, { ...FILE, items: [ARTICLE, { ...newer, publishedAt: '2024-03-01', url: 'https://example.com/other' }, newer] });
  assert.deepEqual(await s.call(), { ...FILE, items: [newer] });
  assert(s.calls.every(c => c.options.method === 'GET'));
});

test('only a missing object is empty, and failure or corrupt content cannot be silently overwritten', async t => {
  const s = server(t);
  s.read = () => Response.json({ code: 'NoSuchKey' }, { status: 404 });
  assert.deepEqual(await s.call(), { updatedAt: null, items: [] });
  for (const read of [
    () => Response.json({ code: 'NoSuchBucket', message: 'Bucket not found' }, { status: 404 }),
    () => Response.json({ message: 'PRIVATE_PROVIDER_ERROR' }, { status: 403 }),
    () => Response.redirect('https://foreign.invalid/'),
    () => Response.json({ ...FILE, items: [] }),
    () => Response.json({ ...FILE, secret: 'PRIVATE_PROPERTY' }),
    () => new Response('PRIVATE_MALFORMED'),
    () => new Response('x'.repeat(65537)),
    () => { throw new Error('PRIVATE_PROVIDER_ERROR'); }
  ]) {
    s.read = read;
    await s.call({}, 502);
    await s.call({ body: EDIT }, 502);
  }
  assert(s.calls.every(c => c.options.method === 'GET'));
});

test('Storage conflicts and bad acknowledgements do not report a successful save', async t => {
  const s = server(t);
  for (const status of [409, 412, 400]) {
    s.write = () => Response.json({ statusCode: '409', message: 'PRIVATE_DUPLICATE' }, { status });
    await s.call({ body: EDIT }, 409);
  }
  s.write = () => Response.json({ Key: 'PRIVATE_FOREIGN_PATH' });
  await s.call({ body: EDIT }, 502);
  s.write = () => Response.json({ message: 'PRIVATE_MIME' }, { status: 415 });
  await s.call({ body: EDIT }, 502);
});

test('committed Storage RLS permits local reads and denies direct mutation of the news file, including by admins', async t => {
  const require = createRequire(import.meta.url);
  try { require.resolve('@electric-sql/pglite'); }
  catch { return t.skip('Set NODE_PATH to the project SQL test dependencies to exercise PostgreSQL RLS.'); }
  const { PGlite } = require('@electric-sql/pglite');
  const db = new PGlite();
  t.after(() => db.close());
  // Reuse the same baseline as company-office-stamp.sql.cjs. The only excluded
  // permissive SELECT policy requires a registered, explicitly shared vehicle.
  const fixture = readFileSync(new URL('recycle-bin-db.cjs', import.meta.url), 'utf8');
  const baseline = JSON.parse(/const BASELINE=(.*);\n/.exec(fixture)[1]);
  await db.exec([
    'create role authenticated',
    'create schema auth',
    'create schema storage',
    "create function auth.uid() returns uuid language sql stable as $$select current_setting('request.jwt.claim.sub')::uuid$$",
    'create table public.zc_members(user_id uuid primary key,company_id uuid,active boolean,role text)',
    'create table storage.objects(bucket_id text,name text,primary key(bucket_id,name))',
    'alter table storage.objects enable row level security',
    'grant usage on schema auth,storage to authenticated',
    'grant select on public.zc_members to authenticated',
    'grant select,insert,update,delete on storage.objects to authenticated',
    baseline.functions.find(f => f.name === 'zc_is_member').definition
  ].join(';\n'));
  for (const p of baseline.policies.filter(p => p.schema === 'storage' && p.table === 'objects' &&
    p.permissive === 'PERMISSIVE' && p.name !== 'snote_shared_vehicle_file_read')) {
    await db.exec('create policy "' + p.name + '" on storage.objects for ' + p.command + ' to ' + p.roles.join(',') +
      (p.using ? ' using (' + p.using + ')' : '') + (p.check ? ' with check (' + p.check + ')' : ''));
  }
  const name = KEY.slice('zc-vehicle-private/'.length);
  await db.query("insert into storage.objects values ('zc-vehicle-private',$1)", [name]);
  for (const [role, company, active, count] of [
    ['admin', COMPANY, true, 1], ['accountant', COMPANY, true, 1], ['dealer', COMPANY, true, 1],
    ['admin', OTHER, true, 0], ['admin', COMPANY, false, 0]
  ]) {
    await db.exec('reset role; delete from public.zc_members');
    await db.query('insert into public.zc_members values ($1,$2,$3,$4)', [USER, company, active, role]);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [USER]);
    await db.exec('set role authenticated');
    assert.equal((await db.query('select name from storage.objects')).rows.length, count);
    await assert.rejects(db.query("insert into storage.objects values ('zc-vehicle-private',$1)", [name]), { code: '42501' });
    assert.equal((await db.query('update storage.objects set name=name returning name')).rows.length, 0);
    assert.equal((await db.query('delete from storage.objects returning name')).rows.length, 0);
  }
});
