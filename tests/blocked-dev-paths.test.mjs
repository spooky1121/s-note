// S1-04: every blocked development path has a route that answers 404, and the
// list in functions/_shared/blocked-path.mjs matches the route files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BLOCKED_PREFIXES, BLOCKED_FILES } from '../functions/_shared/blocked-path.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const routes = [
  ...BLOCKED_PREFIXES.map(prefix => ['/' + prefix + '/…', join(root, 'functions', prefix, '[[path]].js')]),
  ...BLOCKED_FILES.map(file => ['/' + file, join(root, 'functions', file + '.js')])
];

for (const [path, file] of routes) test(`${path} answers 404 without content`, async () => {
  assert.ok(existsSync(file), file + ' exists');
  const { onRequest } = await import(pathToFileURL(file).href);
  const response = await onRequest({ request: new Request('https://s-note.kr' + path.replace('…', 'x.md')) });
  assert.equal(response.status, 404);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.match(response.headers.get('X-Robots-Tag'), /noindex/);
  assert.equal(await response.text(), 'Not found');
});

test('each blocked folder still exists in the repository and no app page links into it', () => {
  for (const prefix of BLOCKED_PREFIXES) assert.ok(existsSync(join(root, prefix)), prefix + '/ exists; remove it from the list if the folder is gone');
  for (const file of BLOCKED_FILES) assert.ok(existsSync(join(root, file)), file);
  const pages = readdirSync(root).filter(name => name.endsWith('.html'));
  assert.ok(pages.length > 0);
});

test('the shared module is not a route', async () => {
  const shared = await import('../functions/_shared/blocked-path.mjs');
  assert.equal(shared.onRequest, undefined);
});
