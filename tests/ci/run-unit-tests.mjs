#!/usr/bin/env node
// S-NOTE unit test gate for pull requests.
//
// Runs every tests/*.test.{mjs,cjs} and tests/encar/*.test.{mjs,cjs} file in
// its own `node --test` process and compares the outcome with a fixed list of
// known failures (tests/ci/known-failures.json). Files that CI cannot run are
// listed with a reason in tests/ci/excluded.json.
//
// A known-failure entry is accepted only when it matches exactly:
//   subtests   { "parent > child": "ErrorName: first error line" }  failing subtests
//              by full hierarchy, each with its error signature
//   crash      "ErrorName: message"   the file fails before any subtest result
// Timeouts always fail. TAP may buffer output, so the last signal is diagnostic only.
//
// The check fails (exit 1) on:
//   NEW       a failure, crash or timeout that the list does not describe,
//             including a listed subtest failing with a different error
//   MISSING   a listed subtest that no longer runs (skipped, renamed, removed)
//   RESOLVED  a listed failure that now passes (remove it in the same PR)
//   LIST      a malformed list or an entry for a file that does not exist
//
// Usage: node tests/ci/run-unit-tests.mjs [--concurrency N] [--timeout SECONDS] [--print-baseline]

import { spawn } from 'node:child_process';
import { readFileSync, readdirSync, existsSync, appendFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SEP = ' > ', AFTER_LAST = '(last reported test finished)', FILE_START = '(file start)';

export function normalize(text, base = root) {
  return String(text).split(base + '/').join('').replace(/\s+/g, ' ').trim().slice(0, 200);
}

// Parse `node --test --test-reporter=tap` output into full-path results.
export function parseTap(output, base = root) {
  const lines = String(output).split('\n');
  const stack = [], open = new Set(), results = new Map();
  let crash = '', fallback = '';
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const subtest = /^((?: {4})*)# Subtest: (.*)$/.exec(line);
    if (subtest) {
      const level = subtest[1].length / 4;
      stack.length = level; stack[level] = normalize(subtest[2], base);
      open.add(stack.slice(0, level + 1).join(SEP));
      continue;
    }
    const result = /^((?: {4})*)(not ok|ok) \d+ - (.*?)(?: # (SKIP|TODO)\b.*)?$/.exec(line);
    if (result) {
      const level = result[1].length / 4;
      stack.length = level; stack[level] = normalize(result[3], base);
      const path = stack.slice(0, level + 1).join(SEP);
      open.delete(path);
      const status = result[4] ? 'skipped' : result[2] === 'ok' ? 'passed' : 'failed';
      const signature = status === 'failed' ? errorSignature(lines, index + 1, result[1].length + 2, base) : '';
      // Repeated test names are legal. A later pass must never erase a failure.
      let key = path, occurrence = 1;
      while (results.has(key)) key = path + ' [#' + (++occurrence) + ']';
      results.set(key, { status, signature, level });
      continue;
    }
    if (!crash) {
      const thrown = /^#\s+((?:[A-Z]\w*)?Error(?: \[[A-Z_]+\])?: .*)$/.exec(line);
      if (thrown) crash = normalize(thrown[1], base);
      else if (!fallback) { const code = /\b(ERR_[A-Z_]+)\b/.exec(line); if (code && line.startsWith('#')) fallback = code[1]; }
    }
  }
  // A file that throws before any test reports itself as one failed test named
  // after the file with the generic 'test failed'. Judge that as a crash instead.
  for (const [path, value] of results) if (value.level === 0 && /\.test\.(mjs|cjs)$/.test(path) && value.status === 'failed') results.delete(path);
  // Only the innermost failure matters: a parent fails because a child failed.
  for (const [path, value] of results) {
    if (value.status !== 'failed') continue;
    for (const [other, child] of results) if (child.status === 'failed' && other.startsWith(path + SEP)) { value.status = 'parent-of-failure'; break; }
  }
  // Where a killed file stopped: the deepest subtest still open, or after the
  // last test when every test finished but the process did not exit.
  const running = [...open].sort((a, b) => b.split(SEP).length - a.split(SEP).length)[0] || (results.size ? AFTER_LAST : FILE_START);
  return { results, crash: crash || fallback, running };
}

function errorSignature(lines, start, indent, base) {
  const pad = ' '.repeat(indent);
  if (lines[start]?.trim() !== '---') return '';
  let name = '', message = '';
  for (let index = start + 1; index < lines.length && lines[index].trim() !== '...'; index++) {
    const line = lines[index];
    if (!line.startsWith(pad) || line.startsWith(pad + ' ')) continue;
    const field = /^(\w+): (.*)$/.exec(line.slice(indent));
    if (!field) continue;
    if (field[1] === 'name') name = field[2].replace(/^'|'$/g, '');
    if (field[1] === 'error' && !message) {
      if (['|-', '|', '>-', '>'].includes(field[2])) {
        for (let next = index + 1; next < lines.length; next++) {
          if (!lines[next].startsWith(pad + '  ') && lines[next].trim()) break;
          const text = lines[next].trim();
          if (text) { message = text; break; }
        }
      } else message = field[2].replace(/^'|'$/g, '');
    }
  }
  return normalize((name ? name + ': ' : '') + message, base);
}

// Compare one file's outcome with its list entry.
export function judge({ file, code, timedOut, parsed }, entry) {
  const lines = [], add = (word, text) => lines.push(`${word.padEnd(9)} ${file}: ${text}`);
  const failed = [...parsed.results].filter(([, value]) => value.status === 'failed');
  const expected = entry?.subtests || {};
  const exitedClean = code === 0 && !timedOut;
  let gate = false;

  if (!entry) {
    if (exitedClean && !failed.length) return { lines, gate, kind: 'passed' };
    if (timedOut) add('NEW', `timed out, last TAP position: "${parsed.running}"`);
    for (const [path, value] of failed) add('NEW', `"${path}" failed: ${value.signature}`);
    if (!timedOut && !failed.length) add('NEW', `crashed: ${parsed.crash || 'exit ' + code}`);
    return { lines, gate: true, kind: 'new' };
  }

  if (timedOut) { add('NEW', 'timed out, last TAP position: ' + parsed.running); gate = true; }
  const crashed = !timedOut && code !== 0 && !failed.length;
  if (crashed) {
    if (!entry.crash) { add('NEW', `crashed: ${parsed.crash || 'exit ' + code} (list has no crash entry)`); gate = true; }
    else if (parsed.crash !== entry.crash) { add('NEW', `crashed with "${parsed.crash || 'exit ' + code}", list expects "${entry.crash}"`); gate = true; }
  } else if (entry.crash && !timedOut) {
    add('RESOLVED', `no longer crashes with "${entry.crash}"; update the entry`); gate = true;
  }
  for (const [path, value] of failed) {
    if (!Object.hasOwn(expected, path)) { add('NEW', `"${path}" failed: ${value.signature}`); gate = true; }
    else if (value.signature !== expected[path]) { add('NEW', `"${path}" failed with a different error: ${value.signature} (list: ${expected[path]})`); gate = true; }
  }
  for (const path of Object.keys(expected)) {
    const seen = parsed.results.get(path);
    if (seen?.status === 'failed' || seen?.status === 'parent-of-failure') continue;
    if (seen?.status === 'passed') { add('RESOLVED', `"${path}" now passes; remove it from the list`); gate = true; }
    else if (seen?.status === 'skipped') { add('MISSING', `"${path}" is now skipped; review and update the list`); gate = true; }
    else if (!timedOut && !crashed) { add('MISSING', `"${path}" no longer runs; review and update the list`); gate = true; }
  }
  if (exitedClean && !failed.length && !gate) { add('RESOLVED', 'the whole file now passes; remove its entry'); gate = true; }
  if (!gate) add('KNOWN', `${entry.reason} [${entry.card}]`);
  return { lines, gate, kind: gate ? 'mismatch' : 'known' };
}

export function validateLists(excluded, known, exists = file => existsSync(join(root, file))) {
  const problems = [];
  for (const [list, name] of [[excluded, 'excluded.json'], [known, 'known-failures.json']]) {
    if (!list || typeof list !== 'object' || Array.isArray(list)) { problems.push(`${name} must be an object keyed by file path`); continue; }
    for (const file of Object.keys(list)) if (!file.startsWith('_') && !exists(file)) problems.push(`${name}: ${file} does not exist; remove the entry`);
  }
  for (const [file, entry] of Object.entries(known || {})) {
    if (file.startsWith('_')) continue;
    if (!entry || typeof entry.reason !== 'string' || !entry.reason || typeof entry.card !== 'string' || !entry.card) problems.push(`known-failures.json: ${file} needs "reason" and "card"`);
    if (entry && entry.subtests !== undefined && (typeof entry.subtests !== 'object' || Array.isArray(entry.subtests) || entry.subtests === null)) problems.push(`known-failures.json: ${file} "subtests" must map a subtest path to its error signature`);
    if (entry && Object.hasOwn(entry, 'timeoutAt')) problems.push(file + ': timeouts cannot be allowlisted');
    if (entry && !entry.subtests && !entry.crash) problems.push(`known-failures.json: ${file} describes no failure`);
    if (excluded?.[file]) problems.push(`${file} is both excluded and a known failure; keep one`);
  }
  return problems;
}

export function baselineEntry({ timedOut, code, parsed }) {
  const entry = {}, failed = [...parsed.results].filter(([, value]) => value.status === 'failed');
  if (failed.length) entry.subtests = Object.fromEntries(failed.map(([path, value]) => [path, value.signature]));
  if (!timedOut && code !== 0 && !failed.length) entry.crash = parsed.crash || 'exit ' + code;
  // The last TAP position cannot identify an unreported, still running test.
  return entry;
}

function run(file, timeoutMs) {
  return new Promise(resolve => {
    const started = Date.now();
    // detached: the runner and the worker it spawns share a new process group,
    // so a timeout can stop the worker too (killing only the runner leaves it alive).
    const child = spawn(process.execPath, ['--test', '--test-reporter=tap', file], { cwd: root, env: { ...process.env, CI: 'true' }, detached: true });
    let output = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', chunk => { output += chunk; });
    child.stderr.on('data', chunk => { output += chunk; });
    let timedOut = false;
    const killGroup = () => { try { process.kill(-child.pid, 'SIGKILL'); } catch { child.kill('SIGKILL'); } };
    const timer = setTimeout(() => { timedOut = true; killGroup(); }, timeoutMs);
    child.on('close', code => {
      clearTimeout(timer);
      if (timedOut) killGroup(); // anything left in the group after the runner closed
      resolve({ file, code, timedOut, seconds: Math.round((Date.now() - started) / 1000), parsed: parseTap(output) });
    });
  });
}

async function main() {
  const args = process.argv.slice(2);
  const option = (name, fallback) => { const index = args.indexOf(name); return index >= 0 && args[index + 1] ? Number(args[index + 1]) : fallback; };
  const concurrency = Math.max(1, option('--concurrency', 2)), timeoutMs = Math.max(10, option('--timeout', 300)) * 1000;
  const readList = name => JSON.parse(readFileSync(join(root, 'tests', 'ci', name), 'utf8'));
  const excluded = readList('excluded.json'), known = readList('known-failures.json');
  const testFile = name => /\.test\.(mjs|cjs)$/.test(name);
  const files = [
    ...readdirSync(join(root, 'tests')).filter(testFile).map(name => 'tests/' + name),
    ...readdirSync(join(root, 'tests', 'encar')).filter(testFile).map(name => 'tests/encar/' + name),
  ].sort();
  const problems = validateLists(excluded, known);
  for (const file of Object.keys(known)) if (!file.startsWith('_') && existsSync(join(root, file)) && !files.includes(file)) problems.push(`known-failures.json: ${file} is not a test file the gate runs`);

  const queue = files.filter(file => !excluded[file]), results = [];
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (queue.length) {
      const result = await run(queue.shift(), timeoutMs);
      results.push(result);
      process.stdout.write(`${result.code === 0 && !result.timedOut ? 'pass' : 'FAIL'}  ${result.file} (${result.seconds}s)\n`);
    }
  }));
  results.sort((a, b) => a.file.localeCompare(b.file));

  const counts = { passed: 0, known: 0, gate: 0 }, report = [], baseline = {};
  for (const result of results) {
    const verdict = judge(result, known[result.file]);
    report.push(...verdict.lines);
    if (verdict.kind === 'passed') counts.passed++;
    else if (verdict.kind === 'known') counts.known++;
    if (verdict.gate) counts.gate++;
    if (verdict.kind !== 'passed') baseline[result.file] = baselineEntry(result);
  }

  const excludedCount = files.filter(file => excluded[file]).length;
  const header = `files ${results.length} run, ${excludedCount} excluded | passed ${counts.passed} | known failures ${counts.known} | files failing the gate ${counts.gate}`;
  console.log('\n' + header);
  for (const line of report) console.log(line);
  for (const line of problems) console.log('LIST      ' + line);
  if (args.includes('--print-baseline')) console.log('\nBASELINE-JSON ' + JSON.stringify(baseline));

  if (process.env.GITHUB_STEP_SUMMARY) {
    const lines = ['## S-NOTE unit tests', '', header, '', '```', ...report, ...problems.map(line => 'LIST      ' + line), '```', '',
      '<details><summary>Excluded files</summary>', '', ...Object.entries(excluded).filter(([file]) => !file.startsWith('_')).map(([file, reason]) => `- \`${file}\`: ${reason}`), '', '</details>'];
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n');
  }
  process.exitCode = counts.gate || problems.length ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
