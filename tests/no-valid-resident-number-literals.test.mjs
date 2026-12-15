// S1-02 guard: no checksum-valid resident-number literal may be stored in
// tests/, docs/ or app code. Build test values with tests/synthetic-resident-number.cjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { checkDigit } = createRequire(import.meta.url)('./synthetic-resident-number.cjs');
const PATTERN = /(?<![\d.])(\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01]))-?([1-4]\d{6})(?!\d)/g;
const TEXT = /\.(m?js|cjs|ts|html|css|json|md|sql|csv|txt|py|toml|ya?ml)$/;

test('no checksum-valid resident-number literal is stored in the repository', () => {
  const files = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0').filter(file => TEXT.test(file));
  const found = [];
  for (const file of files) {
    let text;
    try { text = readFileSync(join(root, file), 'utf8'); } catch { continue; }
    for (const match of text.matchAll(PATTERN)) {
      const digits = match[1] + match[2];
      if (checkDigit(digits.slice(0, 12)) === Number(digits[12])) found.push(file + ':' + (text.slice(0, match.index).split('\n').length));
    }
  }
  assert.deepEqual(found, [], 'checksum-valid literals (values not shown): ' + found.join(', '));
});
