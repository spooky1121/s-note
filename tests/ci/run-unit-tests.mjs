#!/usr/bin/env node
// S-NOTE unit test gate for pull requests.
//
// Runs every tests/*.test.{mjs,cjs} and tests/encar/*.test.{mjs,cjs} file in
// its own `node --test` process and compares the failing subtests with a fixed
// list of known failures (tests/ci/known-failures.json). Files that need
// something CI cannot provide are listed with a reason in tests/ci/excluded.json.
//
// Exit code 1 when:
//   - a subtest fails that is not on the known-failure list (new failure),
//   - a file times out or crashes without a known-failure entry,
//   - a known failure now passes (remove it from the list in the same PR),
//   - a list entry names a file that no longer exists.
//
// Usage: node tests/ci/run-unit-tests.mjs [--concurrency N] [--timeout SECONDS]

import { spawn } from 'node:child_process';
import { readFileSync, readdirSync, existsSync, appendFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? Number(args[index + 1]) : fallback;
};
const concurrency = Math.max(1, option('--concurrency', 2));
const timeoutMs = Math.max(10, option('--timeout', 300)) * 1000;

const readList = file => {
  const value = JSON.parse(readFileSync(join(root, 'tests', 'ci', file), 'utf8'));
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(file + ' must be an object keyed by file path');
  return value;
};
const excluded = readList('excluded.json');
const known = readList('known-failures.json');

const testFile = name => /\.test\.(mjs|cjs)$/.test(name);
const files = [
  ...readdirSync(join(root, 'tests')).filter(testFile).map(name => 'tests/' + name),
  ...readdirSync(join(root, 'tests', 'encar')).filter(testFile).map(name => 'tests/encar/' + name),
].sort();

const problems = [];
for (const [list, name] of [[excluded, 'excluded.json'], [known, 'known-failures.json']]) {
  for (const file of Object.keys(list)) {
    if (file.startsWith('_')) continue;
    if (!existsSync(join(root, file))) problems.push(`${name}: ${file} does not exist; remove the entry.`);
  }
}
for (const file of Object.keys(known)) {
  if (file.startsWith('_')) continue;
  const entry = known[file];
  if (!entry || typeof entry.reason !== 'string' || !entry.reason || typeof entry.card !== 'string' || !entry.card) {
    problems.push(`known-failures.json: ${file} needs "reason" and "card".`);
  }
  if (excluded[file]) problems.push(`${file} is both excluded and a known failure; keep one.`);
}

// TAP from `node --test --test-reporter=tap`: collect top-level subtest results.
function parseTap(output) {
  const failed = [], passed = [];
  for (const line of output.split('\n')) {
    const match = /^(?:    )?(not ok|ok) \d+ - (.*?)(?: # (SKIP|TODO).*)?$/.exec(line);
    if (!match || /^\s{8}/.test(line)) continue;
    // Crashed files are reported under their absolute path; keep names machine-independent.
    const name = match[2].trim().split(root + '/').join('');
    if (match[3]) continue;
    (match[1] === 'ok' ? passed : failed).push(name);
  }
  const count = key => Number((new RegExp('^# ' + key + ' (\\d+)', 'm').exec(output) || [])[1] ?? NaN);
  return { failed, passed, pass: count('pass'), fail: count('fail') };
}

function run(file) {
  return new Promise(resolve => {
    const started = Date.now();
    const child = spawn(process.execPath, ['--test', '--test-reporter=tap', file], { cwd: root, env: { ...process.env, CI: 'true' } });
    let output = '';
    child.stdout.on('data', chunk => { output += chunk; });
    child.stderr.on('data', chunk => { output += chunk; });
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, timeoutMs);
    child.on('close', code => {
      clearTimeout(timer);
      resolve({ file, code, timedOut, seconds: Math.round((Date.now() - started) / 1000), output, ...parseTap(output) });
    });
  });
}

const queue = files.filter(file => !excluded[file]);
const results = [];
async function worker() {
  while (queue.length) {
    const result = await run(queue.shift());
    results.push(result);
    process.stdout.write(`${result.code === 0 && !result.timedOut ? 'pass' : 'FAIL'}  ${result.file} (${result.seconds}s)\n`);
  }
}
await Promise.all(Array.from({ length: concurrency }, worker));
results.sort((a, b) => a.file.localeCompare(b.file));

const summary = { passedFiles: 0, knownFailures: 0, newFailures: 0, resolvedKnown: 0, excluded: files.filter(file => excluded[file]).length };
const report = [];
for (const result of results) {
  const entry = known[result.file];
  const expected = new Set(entry?.subtests || []);
  const fileFailed = result.code !== 0 || result.timedOut;
  if (!fileFailed) {
    summary.passedFiles++;
    if (entry) {
      summary.resolvedKnown++;
      report.push(`RESOLVED  ${result.file}: listed as a known failure but now passes. Remove it from known-failures.json.`);
    }
    continue;
  }
  if (!entry) {
    summary.newFailures++;
    const why = result.timedOut ? `timed out after ${timeoutMs / 1000}s` : result.failed.length ? 'failed: ' + result.failed.join(' | ') : `exited with code ${result.code}`;
    report.push(`NEW       ${result.file}: ${why}`);
    report.push(result.output.split('\n').filter(line => /Error|error:|expected|actual|Cannot find/.test(line)).slice(0, 12).map(line => '          ' + line.trim()).join('\n'));
    continue;
  }
  if (result.timedOut && !entry.timeout) {
    summary.newFailures++;
    report.push(`NEW       ${result.file}: timed out (not expected by known-failures.json).`);
    continue;
  }
  const unexpected = result.failed.filter(name => !expected.has(name));
  const fixed = [...expected].filter(name => !result.failed.includes(name) && result.passed.includes(name));
  if (unexpected.length || (!result.timedOut && !result.failed.length)) {
    summary.newFailures++;
    report.push(`NEW       ${result.file}: ${unexpected.length ? 'unexpected failures: ' + unexpected.join(' | ') : 'crashed without a subtest result (exit ' + result.code + ')'}`);
    continue;
  }
  summary.knownFailures++;
  report.push(`KNOWN     ${result.file}: ${entry.reason} [${entry.card}]`);
  if (fixed.length) {
    summary.resolvedKnown++;
    report.push(`RESOLVED  ${result.file}: these listed subtests now pass; remove them: ${fixed.join(' | ')}`);
  }
}

const header = `files ${results.length} run, ${summary.excluded} excluded | passed ${summary.passedFiles} | known failures ${summary.knownFailures} | new failures ${summary.newFailures} | resolved known ${summary.resolvedKnown}`;
console.log('\n' + header);
for (const line of report) if (line) console.log(line);
for (const line of problems) console.log('LIST      ' + line);

if (process.env.GITHUB_STEP_SUMMARY) {
  const lines = ['## S-NOTE unit tests', '', header, '', '```', ...report.filter(Boolean), ...problems.map(line => 'LIST      ' + line), '```', '', '<details><summary>Excluded files</summary>', '', ...Object.entries(excluded).filter(([file]) => !file.startsWith('_')).map(([file, reason]) => `- \`${file}\`: ${reason}`), '', '</details>'];
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n');
}

process.exitCode = summary.newFailures || summary.resolvedKnown || problems.length ? 1 : 0;
