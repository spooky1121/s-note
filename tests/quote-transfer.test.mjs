import assert from 'node:assert/strict';
import test from 'node:test';
import prices from '../assets/vehicle-price-lookup.js';
import values from '../assets/vehicle-standard-value.js';
import { calculateQuoteTransfer as calculate, lookupQuoteStandard as lookup } from '../assets/quote-transfer.mjs';

globalThis.SnoteVehiclePriceLookup = prices;
globalThis.SnoteVehicleStandardValue = values;

const sale = {
  acquiredOn: '2027-04-12', category: 'passenger', use: 'private',
  saleWon: 12_000_000, standardWon: 10_000_000, standardConfirmed: true
};
const vehicle = {
  ...sale, standardConfirmed: false, origin: 'domestic', history: 'unchanged',
  manufactureYearMonth: '2024-03', modelYear: 2025,
  make: '가상제작사', name: '시험승용', format: 'TEST-X', fuel: '전기'
};
const row = {
  category: 'passenger', rawCategory: '승용', origin: 'domestic', priceWon: 27_000_000,
  sheet: '국산 1-1.승용(형식·친환경)', kind: 'format', eco: true, serial: 1, row: 6,
  make: vehicle.make, makeKey: vehicle.make, name: vehicle.name, nameKey: vehicle.name,
  format: vehicle.format, formatKey: vehicle.format, fuel: vehicle.fuel, fuelKey: vehicle.fuel,
  model: '', modelKey: ''
};
function bridge(overrides = {}) {
  return {
    context: () => ({ canWrite: true }),
    prices: async () => ({ source: prices.source, rules: values.rules, candidates: [row], total: 1, ...overrides })
  };
}

test('uses the greater of customer sale net of documented VAT and confirmed standard', () => {
  const input = { ...sale, vatWon: 1_000_000, priceWon: 20_000_000, basisWon: 9_000_000 };
  const gross = calculate(input);
  assert.equal(gross.netSaleWon, 12_000_000);
  assert.equal(gross.taxWon, 840_000);
  assert.equal(gross.standardSource, 'confirmed');
  assert.equal(gross.versions.priceNotice, null);
  const net = calculate({ ...input, vatConfirmed: true });
  assert.equal(net.baseSource, 'sale');
  assert.equal(net.baseWon, 11_000_000);
  assert.equal(net.taxWon, 770_000);
  const minimum = calculate({ ...input, vatConfirmed: true, standardWon: 11_500_000 });
  assert.equal(minimum.baseSource, 'standard');
  assert.equal(minimum.baseWon, 11_500_000);
  assert.equal(minimum.taxWon, 805_000);
});

test('uses registration category and legal use without inventory, EV or light relief', () => {
  for (const [category, rate] of Object.entries({
    passenger: 7, van: 5, truck: 5, special: 5, lightPassenger: 4, lightVan: 4, lightTruck: 4
  })) {
    for (const use of ['private', 'business']) {
      const result = calculate({ ...sale, category, use, stock: true, electric: true, lightRelief: true });
      assert.equal(result.ratePercent, use === 'business' ? 4 : rate);
      assert.equal(result.taxWon, 120_000 * result.ratePercent);
    }
  }
  for (const [saleWon, taxWon] of [[12_000_142, 840_000], [12_000_143, 840_010],
    [Number.MAX_SAFE_INTEGER, 630_503_947_831_860]]) {
    assert.equal(calculate({ ...sale, saleWon }).taxWon, taxWon);
  }
});

test('missing evidence, invalid amounts or a legal exception hold the estimate', () => {
  for (const patch of [
    { acquiredOn: '2027-02-29' }, { acquiredOn: '' }, { category: 'motorcycle' }, { use: 'corporate' },
    { saleWon: 0 }, { saleWon: 12.5 }, { saleWon: Number.MAX_SAFE_INTEGER + 1 },
    { standardConfirmed: false }, { standardConfirmed: 'true' }, { standardWon: 0 }, { standardWon: -1 },
    { vatConfirmed: true }, { vatConfirmed: true, vatWon: -1 }, { vatConfirmed: true, vatWon: sale.saleWon },
    { legalException: true }
  ]) {
    const result = calculate({ ...sale, ...patch });
    assert.equal(result.ok, false);
    assert.equal(result.baseWon, null);
    assert.equal(result.taxWon, null);
    assert.ok(result.reason);
  }
});

test('verified workbook and age use the original manufacture year and one final standard truncation', async () => {
  const match = await lookup(vehicle, bridge({ candidates: [{ ...row, priceWon: 27_001_000 }] }));
  assert.equal(match.ok, true);
  assert.equal(match.valuation.age, 3);
  assert.equal(match.valuation.rateText, '0.518');
  assert.equal(match.standardWon, 13_986_000);
  assert.equal(match.versions.priceSha256, prices.source.sha256);
  assert.equal(match.versions.valuationRuleId, values.rules.id);
  assert.equal(match.versions.valuationSha256, values.rules.sha256);
  const result = calculate({ ...vehicle, standardConfirmed: true }, match);
  assert.equal(result.standardSource, 'official');
  assert.equal(result.baseSource, 'standard');
  assert.equal(result.taxWon, 979_020);
  assert.equal(result.versions, match.versions);
  assert.equal(calculate({ ...vehicle, saleWon: 20_000_000 }, match).taxWon, 1_400_000);
});

test('dealer prior use affects the residual only, and changed-use evidence must stay current', async () => {
  const dealer = { ...vehicle, history: 'dealer', priorUse: 'business' };
  const result = await lookup(dealer, bridge());
  assert.equal(result.valuation.rateText, '0.196');
  assert.equal(calculate(dealer, result).ratePercent, 7);
  const changed = { ...vehicle, history: 'changed', annualUses: ['business', 'business', 'private', 'private'] };
  const pending = lookup(changed, bridge());
  changed.annualUses[1] = 'private';
  const previous = await pending;
  assert.equal(previous.valuation.table, 16);
  assert.equal(calculate(changed, previous).taxWon, null);
});

test('fallback requires one exact model when format is absent from the workbook', async () => {
  const input = { ...vehicle, model: '시험기종' };
  const model = {
    ...row, kind: 'model', sheet: '국산 1-2.승용(기종·친환경)',
    name: '', nameKey: '', format: '', formatKey: '', model: input.model, modelKey: input.model
  };
  const reader = matches => ({
    ...bridge(),
    async prices(ctx, query) {
      const candidates = !query.formatKey && !query.nameKey ? matches : [];
      return bridge({ candidates, total: candidates.length }).prices(ctx, query);
    }
  });
  assert.equal((await lookup(input, reader([model]))).standardWon, 13_986_000);
  assert.equal((await lookup(input, reader([model, { ...model, serial: 2, row: 7 }]))).standardWon, null);
  assert.equal((await lookup(input, reader([{ ...model, model: '시험기종A', modelKey: '시험기종A' }]))).standardWon, null);
});

test('stale or unverified results cannot supply a standard', async () => {
  const match = await lookup(vehicle, bridge());
  for (const patch of [{ acquiredOn: '2028-01-01' }, { name: '다른차' }, { origin: 'imported' }, { use: 'business' }]) {
    assert.equal(calculate({ ...vehicle, ...patch }, match).taxWon, null);
  }
  assert.equal(calculate(vehicle, { ...match, standardWon: 1 }).taxWon, null);
  for (const overrides of [
    { source: { ...prices.source, sha256: 'invalid' } }, { rules: { ...values.rules, id: 'invalid' } },
    { total: 2 }, { candidates: [row, { ...row, row: 7, serial: 2 }], total: 2 },
    { candidates: [], total: 0 }
  ]) {
    const unresolved = await lookup(vehicle, bridge(overrides));
    assert.equal(unresolved.standardWon, null);
    assert.equal(calculate(vehicle, unresolved).taxWon, null);
    assert.equal(calculate({ ...vehicle, standardConfirmed: true }, unresolved).taxWon, 840_000);
  }
});

test('incomplete evidence and unsupported dates skip price reads', async () => {
  let reads = 0;
  const reader = { ...bridge(), prices: async () => { reads++; } };
  for (const patch of [
    { acquiredOn: '2028-01-01' }, { format: '' }, { origin: '' }, { history: 'dealer' },
    { legalException: true }, { manufactureYearMonth: '2027-05' }, { manufactureYear: 2023 },
    { category: 'special' }, { format: '1003' }, { format: 'TAM52CW-B-4-G7A' }
  ]) {
    const result = await lookup({ ...vehicle, ...patch }, reader);
    assert.equal(result.ok, false);
    assert.equal(result.standardWon, null);
  }
  assert.equal(reads, 0);
  assert.equal(calculate({ ...sale, acquiredOn: '2028-01-01' }).taxWon, 840_000);
});

test('a precomputed fixed-use amount that disagrees with the residual table prevents automatic selection',async()=>{
 const result=await lookup(vehicle,bridge({candidates:[{...row,standards:{private:[0,0,0,123]}}]}));
 assert.equal(result.ok,false);
 assert.equal(calculate(vehicle,result).taxWon,null);
});
