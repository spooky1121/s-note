import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('../assets/monthly-workbook-rate-settings.js', import.meta.url), 'utf8');
const { parseDealerRate, validateDealerRateSnapshot, DEALER_RATE_MAX } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const scope = { companyId: 'company-a', userId: 'user-a' };
const month = '2026-11';
const dealer = '11111111-1111-4111-8111-111111111111';
const snapshot = () => ({ ...scope, month, version: 1, rates: { [dealer]: { buyRate: 0, sellRate: 25000, yardRate: null } } });

test('rates retain unset and zero and reject ambiguous or unsafe money', () => {
  for (const raw of ['', ' ', '\t']) assert.equal(parseDealerRate(raw), null);
  assert.equal(parseDealerRate('0'), 0);
  assert.equal(parseDealerRate(' 0010 '), 10);
  assert.equal(parseDealerRate(String(DEALER_RATE_MAX)), DEALER_RATE_MAX);
  for (const raw of ['-0', '-1', '+1', '1.0', '1e3', '1,000', '１', '100원', String(DEALER_RATE_MAX + 1), '9'.repeat(400), null, 1]) assert.throws(() => parseDealerRate(raw), { code: 'INVALID_DATA' });
});

test('snapshots are bound to actor, company and exact month and cloned', () => {
  const input = snapshot();
  const result = validateDealerRateSnapshot(input, { scope, month });
  assert.deepEqual(result, input);
  input.rates[dealer].buyRate = 99;
  assert.equal(result.rates[dealer].buyRate, 0);
  for (const override of [{ companyId: 'other' }, { userId: 'other' }, { month: '2026-10' }, { version: -1 }, { version: 1.5 }, { version: 0 }, { rates: [] }, { rates: new Map() }, { rates: new Date() }]) assert.throws(() => validateDealerRateSnapshot({ ...snapshot(), ...override }, { scope, month }), { code: 'INVALID_DATA' });
  assert.deepEqual(validateDealerRateSnapshot({ ...scope, month, version: 0, rates: {} }, { scope, month }).rates, {});
});

test('the complete saved map must have bounded UUID keys and exact nullable rate fields', () => {
  for (const rates of [
    { name: { buyRate: 0, sellRate: 0, yardRate: 0 } },
    { [dealer]: { buyRate: 0, sellRate: 0 } },
    { [dealer]: { buyRate: 0, sellRate: 0, yardRate: 0, extra: 1 } },
    { [dealer]: { buyRate: -1, sellRate: 0, yardRate: 0 } },
    { [dealer]: { buyRate: '1000', sellRate: 0, yardRate: 0 } },
    { [dealer]: { buyRate: 1, sellRate: DEALER_RATE_MAX + 1, yardRate: 0 } }
  ]) assert.throws(() => validateDealerRateSnapshot({ ...snapshot(), rates }, { scope, month }), { code: 'INVALID_DATA' });
  const rates = Object.fromEntries(Array.from({ length: 2001 }, (_, index) => [index.toString(16).padStart(8, '0') + '-1111-4111-8111-111111111111', { buyRate: null, sellRate: null, yardRate: null }]));
  assert.throws(() => validateDealerRateSnapshot({ ...snapshot(), rates }, { scope, month }), { code: 'INVALID_DATA' });
});
