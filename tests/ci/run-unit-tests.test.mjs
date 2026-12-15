// Self-tests for the CI gate's judgement (tests/ci/run-unit-tests.mjs).
// Synthetic TAP only; nothing here runs another test file.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTap, judge, validateLists, baselineEntry } from './run-unit-tests.mjs';

const BASE = '/repo';
const failBlock = (indent, name, message) => [`${indent}  ---`, `${indent}  error: |-`, `${indent}    ${message}`, `${indent}  name: '${name}'`, `${indent}  ...`];
const tap = lines => lines.flat().join('\n');
const outcome = (output, { code = 1, timedOut = false } = {}) => ({ file: 'tests/a.test.mjs', code, timedOut, parsed: parseTap(output, BASE) });
const words = verdict => verdict.lines.map(line => line.split(' ')[0]);
const entry = extra => ({ reason: 'synthetic', card: 'S2-00', ...extra });

const twoTests = (second = 'not ok', message = 'expected 1') => tap([
  '# Subtest: first', 'ok 1 - first',
  '# Subtest: second', `${second} 2 - second`, second === 'not ok' ? failBlock('', 'AssertionError', message) : []
]);

test('a failure that the list does not describe is NEW', () => {
  const verdict = judge(outcome(twoTests()), undefined);
  assert.equal(verdict.gate, true);
  assert.deepEqual(words(verdict), ['NEW']);
  assert.match(verdict.lines[0], /"second" failed: AssertionError: expected 1/);
});

test('a listed failure with the same error is KNOWN and does not fail the gate', () => {
  const verdict = judge(outcome(twoTests()), entry({ subtests: { second: 'AssertionError: expected 1' } }));
  assert.equal(verdict.gate, false);
  assert.deepEqual(words(verdict), ['KNOWN']);
});

test('the same subtest name failing with a different error is NEW', () => {
  const verdict = judge(outcome(twoTests('not ok', 'something else broke')), entry({ subtests: { second: 'AssertionError: expected 1' } }));
  assert.equal(verdict.gate, true);
  assert.match(verdict.lines.join('\n'), /different error/);
});

test('a listed failure that is now skipped is MISSING', () => {
  const output = tap(['# Subtest: first', 'ok 1 - first', '# Subtest: second', 'ok 2 - second # SKIP not now']);
  const verdict = judge(outcome(output, { code: 0 }), entry({ subtests: { second: 'AssertionError: expected 1' } }));
  assert.equal(verdict.gate, true);
  assert.ok(words(verdict).includes('MISSING'));
});

test('a listed failure that disappeared is MISSING', () => {
  const output = tap(['# Subtest: first', 'ok 1 - first', '# Subtest: other', 'not ok 2 - other', failBlock('', 'AssertionError', 'x')]);
  const verdict = judge(outcome(output), entry({ subtests: { second: 'AssertionError: expected 1', other: 'AssertionError: x' } }));
  assert.equal(verdict.gate, true);
  assert.ok(words(verdict).includes('MISSING'));
});

test('a listed failure that now passes is RESOLVED and fails the gate', () => {
  const verdict = judge(outcome(twoTests('ok'), { code: 0 }), entry({ subtests: { second: 'AssertionError: expected 1' } }));
  assert.equal(verdict.gate, true);
  assert.ok(words(verdict).includes('RESOLVED'));
});

test('a new failure nested under a listed parent is judged by its full path', () => {
  const output = tap([
    '# Subtest: suite', '    # Subtest: listed', '    not ok 1 - listed', failBlock('    ', 'AssertionError', 'old'),
    '    # Subtest: fresh', '    not ok 2 - fresh', failBlock('    ', 'AssertionError', 'new'),
    'not ok 1 - suite', failBlock('', 'Error', '2 subtests failed')
  ]);
  const verdict = judge(outcome(output), entry({ subtests: { 'suite > listed': 'AssertionError: old' } }));
  assert.equal(verdict.gate, true);
  assert.match(verdict.lines.join('\n'), /NEW\s+tests\/a\.test\.mjs: "suite > fresh" failed/);
  assert.doesNotMatch(verdict.lines.join('\n'), /"suite" failed/, 'a parent that fails only because of its children is not reported');
});

test('a crash matches only the listed crash signature', () => {
  const output = tap(['# ReferenceError: MutationObserver is not defined', '#     at ' + BASE + '/tests/a.test.mjs:1:1', '# Subtest: tests/a.test.mjs', 'not ok 1 - tests/a.test.mjs', failBlock('', 'Error', 'test failed')]);
  const parsed = parseTap(output, BASE);
  assert.equal(parsed.results.size, 0, 'the file-level "test failed" result is treated as a crash');
  const crashed = { file: 'tests/a.test.mjs', code: 1, timedOut: false, parsed };
  assert.equal(judge(crashed, entry({ crash: 'ReferenceError: MutationObserver is not defined' })).gate, false);
  assert.equal(judge(crashed, entry({ crash: 'TypeError: something else' })).gate, true);
  assert.equal(judge(crashed, entry({ subtests: { x: 'y' } })).gate, true, 'a crash in a file listed only for subtests is NEW');
});

test('timeout always fails even if the last TAP signal matches an older exception', () => {
  const output = tap(['# Subtest: first', 'ok 1 - first', '# Subtest: slow one']);
  const timed = outcome(output, { code: null, timedOut: true });
  assert.equal(timed.parsed.running, 'slow one');
  assert.equal(judge(timed, entry({ timeoutAt: 'slow one' })).gate, true);
  assert.equal(judge(timed, entry({ timeoutAt: 'another' })).gate, true);
  assert.equal(judge(timed, entry({ subtests: { first: 'x' } })).gate, true, 'a listed subtest that passed before the timeout is RESOLVED');
  assert.equal(judge(timed, undefined).gate, true);
});

test('a timeout does not mark listed subtests that never ran as MISSING', () => {
  const output = tap(['# Subtest: first', 'not ok 1 - first', failBlock('', 'AssertionError', 'a'), '# Subtest: slow one']);
  const timed = outcome(output, { code: null, timedOut: true });
  const verdict = judge(timed, entry({ timeoutAt: 'slow one', subtests: { first: 'AssertionError: a', later: 'AssertionError: b' } }));
  assert.equal(verdict.gate, true);
  assert.deepEqual(words(verdict), ['NEW']);
});

test('absolute paths are removed from names and signatures', () => {
  const output = tap(['# Subtest: ' + BASE + '/tests/a.test.mjs', 'not ok 1 - ' + BASE + '/tests/a.test.mjs', failBlock('', 'Error', 'open ' + BASE + '/assets/x.js')]);
  const named = tap(['# Subtest: opens ' + BASE + '/assets/x.js', 'not ok 1 - opens ' + BASE + '/assets/x.js', failBlock('', 'Error', 'open ' + BASE + '/assets/x.js')]);
  const parsed = parseTap(named, BASE);
  assert.deepEqual([...parsed.results.keys()], ['opens assets/x.js']);
  assert.equal(parsed.results.get('opens assets/x.js').signature, 'Error: open assets/x.js');
  assert.equal(parseTap(output, BASE).results.size, 0, 'a file-named failure is a crash, not a subtest');
});

test('list validation requires reason, card and a described failure', () => {
  const exists = () => true;
  assert.deepEqual(validateLists({}, { 'tests/a.test.mjs': entry({ subtests: { a: 'b' } }) }, exists), []);
  assert.equal(validateLists({}, { 'tests/a.test.mjs': { subtests: { a: 'b' } } }, exists).length, 1);
  assert.equal(validateLists({}, { 'tests/a.test.mjs': entry({}) }, exists).length, 1);
  assert.equal(validateLists({}, { 'tests/a.test.mjs': entry({ subtests: ['a'] }) }, exists).length, 1);
  assert.equal(validateLists({ 'tests/a.test.mjs': 'x' }, { 'tests/a.test.mjs': entry({ crash: 'x' }) }, exists).length, 1);
  assert.equal(validateLists({}, { 'tests/gone.test.mjs': entry({ crash: 'x' }) }, () => false).length, 1);
});

test('baseline entries describe exactly what was observed', () => {
  assert.deepEqual(baselineEntry(outcome(twoTests())), { subtests: { second: 'AssertionError: expected 1' } });
  const timed = outcome(tap(['# Subtest: slow']), { code: null, timedOut: true });
  assert.deepEqual(baselineEntry(timed), {});
  assert.ok(validateLists({}, { 'tests/a.test.mjs': entry({ timeoutAt: 'slow' }) }, () => true).length);
});

test('a file that hangs after its last test is located as such, and crash lines prefer the error message', () => {
  const hung = outcome(tap(['# Subtest: only', 'ok 1 - only']), { code: null, timedOut: true });
  assert.equal(hung.parsed.running, '(last reported test finished)');
  assert.equal(outcome(tap([]), { code: null, timedOut: true }).parsed.running, '(file start)');
  const parsed = parseTap(tap(['#     throw new ERR_SOMETHING(specifier, base);', '# Error: ENOENT: no such file or directory, open \'' + BASE + '/assets/x.js\'']), BASE);
  assert.equal(parsed.crash, "Error: ENOENT: no such file or directory, open 'assets/x.js'");
  assert.equal(parseTap(tap(['#     throw new ERR_SOMETHING(specifier, base);']), BASE).crash, 'ERR_SOMETHING');
  assert.equal(parseTap(tap(['# TypeError [ERR_UNSUPPORTED_RESOLVE_REQUEST]: Failed to resolve']), BASE).crash, 'TypeError [ERR_UNSUPPORTED_RESOLVE_REQUEST]: Failed to resolve');
});

test('duplicate subtest names retain both outcomes in either order and cannot hide a new failure', () => {
  const fail = i => ['not ok ' + i + ' - same', ...failBlock('', 'AssertionError', 'changed')];
  for (const lines of [[...fail(1), 'ok 2 - same'], ['ok 1 - same', ...fail(2)]]) {
    const result = outcome(tap(lines));
    assert.equal(result.parsed.results.size, 2);
    assert.deepEqual(words(judge(result, undefined)), ['NEW']);
  }
  const both = outcome(tap([...fail(1), ...fail(2)]));
  assert.deepEqual(words(judge(both, entry({ subtests: { same: 'AssertionError: changed' } }))), ['NEW']);
});
