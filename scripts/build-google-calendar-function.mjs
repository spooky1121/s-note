#!/usr/bin/env node
// One source of truth: Edge artifacts are generated from the tested modules.
import { readdir, readFile, mkdir, writeFile, rm } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const shared = resolve(root, 'functions/_shared');
const target = resolve(root, 'supabase/functions/google-calendar-sync/generated');
const names = (await readdir(shared)).filter(name => /^google-calendar-.*\.mjs$/.test(name) && !name.endsWith('-proxy.mjs')).sort();
if (!names.includes('google-calendar-runtime.mjs') || !names.includes('google-calendar-engine.mjs')) throw Error('Missing calendar runtime source');
await rm(target, { recursive: true, force: true });
await mkdir(target, { recursive: true });
const hashes = {};
for (const name of names) {
  const bytes = await readFile(resolve(shared, name));
  await writeFile(resolve(target, name), bytes);
  hashes[name] = createHash('sha256').update(bytes).digest('hex');
}
await writeFile(resolve(target, 'manifest.json'), JSON.stringify({ modules: hashes }, null, 2) + '\n');
console.log(JSON.stringify({ generated: 'supabase/functions/google-calendar-sync/generated', modules: hashes }, null, 2));
