import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { createQuoteRegistry, loadQuoteRegistry, calculateBankCost } from '../assets/quote-registry.mjs';

const transferDate = '2027-01-01';
const pending = '확인 필요';
const bev = {
  technology: 'BEV', make: '예시제작사', model: '테스트, "가"', efficiency: '5.2 km/kWh',
  voltage: '400V', capacity: '100 Ah', rangeKm: 400, drive: '전륜구동', tires: '200/60R17', cc: 0, transferDate
};
const header = 'source_sheet_id,technology,manufacturer_raw,model_raw,certified_efficiency_raw,efficiency_unit,cc_raw,charge_range_km_raw,battery_voltage_capacity_raw_V_Ah,fuel_cell_peak_kW_raw,front_tire_raw,drive_raw,effective_date,excluded_date,source_rows';
const row = '2,BEV,예시제작사,"테스트, ""가""",5.20,km/kWh,,400,400 / 100,,200/60R17,전륜구동,2027-01-01,2027-03-01,2';
const csv = (...rows) => '\uFEFF' + [header, ...rows].join('\r\n');
const quote = {
  region: '서울', transferDate, technology: 'ordinary', ecoStatus: '일반', vehicleClass: 'passenger',
  usage: 'private', cc: 1600, seats: 5, baseWon: 10_000_000, salePriceWon: 9_000_000
};
const bank = { verified: true, source: '합성 확인서', date: transferDate, feeWon: 150, resaleWon: 550_000 };

// Stub only the static file requests. All vehicle and bank inputs in these tests are synthetic.
const file = name => readFile(new URL('../assets/quote-rules/' + name, import.meta.url));
const bondRules = JSON.parse(await file('bond_rules_2027.json'));
const registry = createQuoteRegistry({ bondRules, environmentalCsv: csv(row) });
const bond = overrides => registry.calculateBond({ ...quote, ...overrides });

test('load the two local files once and reject mismatched source versions independently', async t => {
  let requests = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests++;
    assert.equal(options.mode, 'same-origin');
    assert.equal(options.credentials, 'omit');
    assert.match(url.searchParams.get('v'), /^[a-f0-9]{64}$/);
    return new Response(await file(url.pathname.split('/').pop()));
  });
  const [first, second] = await Promise.all([loadQuoteRegistry(), loadQuoteRegistry()]);
  assert.equal(first, second);
  assert.equal(requests, 2);
  assert.deepEqual(first.available, { eco: true, bond: true });
  assert.deepEqual(first.counts, { eco: 1354, bond: 16 });
  assert.equal(first.incompleteEcoRows, 1);
  assert.equal(first.regions.length, 16);
  assert.ok(first.versions.bond && first.versions.eco);
  globalThis.fetch.mock.mockImplementation(async url => url.pathname.endsWith('.csv')
    ? new Response(csv(row)) : new Response(await file('bond_rules_2027.json')));
  const stale = await (await import('../assets/quote-registry.mjs?stale')).loadQuoteRegistry();
  assert.deepEqual(stale.available, { eco: false, bond: true });
  assert.equal(stale.matchEco(bev).status, pending);
});

test('manufacturer, model, all certified BEV measurements and dates are required', () => {
  const match = registry.matchEco(bev);
  assert.equal(match.status, '가능');
  assert.equal(match.effectiveFrom, transferDate);
  assert.equal(match.excludedFrom, '2027-03-01');
  assert.match(match.source, /시트 2/);
  assert.equal('discountWon' in match || 'taxWon' in match, false);
  for (const k of ['technology','make','model','efficiency','voltage','capacity','rangeKm','drive','tires','transferDate']) {
    assert.equal(registry.matchEco({ ...bev, [k]: '' }).status, pending, k);
  }
  for (const change of [{ capacity: '100 kWh' }, { rangeKm: 401 }, { cc: 1 }, { drive: '후륜구동' },
    { tires: '200/60R18' }, { efficiency: '5.21' }, { transferDate: '2027-02-29' }]) {
    assert.equal(registry.matchEco({ ...bev, ...change }).status, pending);
  }
  assert.equal(registry.matchEco({ model: bev.model, format: 'TEST', transferDate }).status, pending);
  assert.equal(registry.matchEco({ ...bev, transferDate: '2026-12-31' }).status, '불가능');
  assert.equal(registry.matchEco({ ...bev, transferDate: '2027-02-28' }).status, '가능');
  assert.equal(registry.matchEco({ ...bev, transferDate: '2027-03-01' }).status, '불가능');
  assert.equal(createQuoteRegistry({ environmentalCsv: csv(row, row) }).matchEco(bev).status, pending);
});

test('certified HEV, PHEV, FCEV and bus fields follow the source sheet units', () => {
  const index = createQuoteRegistry({ environmentalCsv: csv(
    '1,HEV,예시,가형,14,km/L,"1,498",,,,R1,전륜,2020-01-01,,2',
    '4,PHEV,예시,가형,20 / 15 / 4,"복합/CS/CD: km/L, km/kWh",1498,,,,R1,전륜,2020-01-01,,2',
    '5,FCEV,예시,가형,80,km/kg,,,,90,R1,전륜,2020-01-01,,2',
    '3,BEV_BUS,예시,가형,1.20,km/kWh,,,500/300,,,,2020-01-01,,2',
    '6,FCEV_BUS_TRUCK,예시,가형,30,km/kg,,,,160,,,2020-01-01,,2'
  ) });
  const match = v => index.matchEco({ transferDate, make:'예시', model:'가형', tires:'R1', drive:'전륜', ...v }).status;
  assert.equal(match({ technology:'HEV', cc:1498, efficiency:14 }), '가능');
  assert.equal(match({ technology:'HEV', cc:1499, efficiency:14 }), pending);
  assert.equal(match({ technology:'PHEV', cc:1498, efficiency:'20/15/4' }), '가능');
  assert.equal(match({ technology:'PHEV', cc:1498, efficiency:'20' }), pending);
  assert.equal(match({ technology:'FCEV', efficiency:80, fuelCellKw:90 }), '가능');
  assert.equal(match({ technology:'FCEV', efficiency:80 }), pending);
  assert.equal(match({ technology:'BEV_BUS', efficiency:1.2, voltage:500, capacity:300 }), '가능');
  assert.equal(match({ technology:'FCEV_BUS_TRUCK', efficiency:30, fuelCellKw:160 }), '가능');
});

test('unavailable, malformed and overlapping source data cannot enable a quote', () => {
  for (const raw of [{}, { environmentalCsv: csv('"'), bondRules: 'invalid' },
    { environmentalCsv: csv(row.replace('2027-03-01', '2027-02-31')), bondRules: { ...bondRules, currency:'USD' } },
    { environmentalCsv: 'make,model\n예시,가형', bondRules: { ...bondRules, region_rules: [...bondRules.region_rules, bondRules.region_rules[0]] } }]) {
    const index = createQuoteRegistry(raw);
    assert.equal(index.matchEco(bev).status, pending);
    assert.equal(index.calculateBond(quote).faceWon, null);
    assert.equal(index.calculateBond(quote).costWon, null);
  }
});

test('regional cc boundaries and rounding for all 16 table entries', () => {
  const cases = {
    서울:[0,600,600,600,600], 부산:[0,400,400,400,400], 대구:[0,0,0,0,0], 인천:[0,300,300,500,500],
    대전:[0,400,400,500,500], 울산:[0,400,400,600,600], 세종:[0,400,400,600,600], 경기:[0,0,400,400,600],
    강원:[0,null,null,null,null], 충북:[0,400,400,600,600], 충남:[0,300,300,400,400], 전북:[0,null,null,null,null],
    전남광주통합특별시:[0,0,300,300,500], 경북:[0,200,200,400,400], '경남(창원 포함)':[0,0,0,0,0], 제주:[null,null,null,null,null]
  };
  assert.deepEqual(registry.regions, Object.keys(cases).sort());
  for (const [region, expected] of Object.entries(cases)) {
    const faces = [1599,1600,1601,2000,2001].map(cc => bond({ region, cc }).faceWon);
    assert.deepEqual(faces, expected.map(n => n == null ? null : n * 1000), region);
  }
  assert.equal(bond({ region:'서울특별시 테스트구', baseWon:10_125_000 }).faceWon, 610_000);
  assert.equal(bond({ baseWon:10_124_999 }).faceWon, 605_000);
  assert.equal(bond({ baseWon:1_000 }).faceWon, 5000);
  assert.equal(bond({ region:'충청북도', baseWon:10_150_000 }).faceWon, 400_000);
  assert.equal(bond({ region:'울산광역시', baseWon:10_150_000 }).faceWon, 405_000);
  assert.equal(bond({ region:'광주' }).faceWon, null);
  assert.equal(bond({ region:'경기도 광주시' }).faceWon, 0);
  assert.equal(bond({ region:'경상남도 창원시', vehicleClass:'truck', usage:'business' }).costWon, 0);
});

test('transfer scope, date, taxpayer base, unsupported exceptions and special classes', () => {
  for (const change of [{ region:'' }, { transferDate:'2027-02-29' }, { transferDate:'2026-12-31' }, { transferDate:'2028-01-01' },
    { vehicleClass:'lightPassenger' }, { usage:'business' }, { seats:7 }, { seats:0 }, { cc:0 }, { cc:null }, { baseWon:null },
    { specialCase:true }, { ecoStatus:pending }, { technology:'' }]) {
    const result = bond(change);
    assert.equal(result.status, pending);
    assert.equal(result.faceWon, null);
    assert.equal(result.costWon, null);
  }
  assert.equal(bond({ region:'인천', vehicleClass:'van', seats:10 }).faceWon, null);
  assert.equal(bond({ region:'인천', vehicleClass:'van', seats:11 }).faceWon, 150_000);
  assert.equal(bond({ region:'울산', vehicleClass:'truck', payloadTon:0.599 }).faceWon, 75_000);
  assert.equal(bond({ region:'울산', vehicleClass:'truck', payloadTon:0.6 }).faceWon, 150_000);
  assert.equal(bond({ region:'울산', vehicleClass:'truck' }).faceWon, null);
  assert.equal(bond({ region:'울산', vehicleClass:'special', usage:'business', payloadTon:0.6 }).faceWon, 50_000);
  assert.equal(bond({ region:'충북', vehicleClass:'passenger', usage:'business' }).faceWon, 100_000);
  const rules = structuredClone(bondRules);
  const fixed = rules.region_rules.find(r => r.region === '인천').additional_base_rules[0];
  delete fixed.rate_bp;
  fixed.fixed_krw = 200_000;
  const index = createQuoteRegistry({ bondRules:rules });
  const result = index.calculateBond({ ...quote, region:'인천', vehicleClass:'van', seats:11, baseWon:null });
  assert.equal(result.faceWon, 200_000);
  assert.equal(result.ratePercent, null);
});

test('zero cc is never the reason for exemption and EV relief is local to an explicit policy', () => {
  const ev = { technology:'BEV', cc:0, ecoStatus:'가능', baseWon:60_000_000 };
  for (const change of [{ region:'부산' }, { region:'충북' }, { region:'강원' }, { region:'인천' },
    { seats:7 }, { usage:'business' }, { ecoStatus:'불가능' }, { ecoStatus:pending }, { technology:'HEV' }]) {
    assert.equal(bond({ ...ev, ...change }).faceWon, null);
  }
  assert.equal(bond(ev).faceWon, 1_100_000);
  assert.equal(bond({ ...ev, baseWon:30_000_000 }).costWon, 0);
  assert.equal(bond({ ...ev, region:'경기' }).faceWon, 0);
  assert.equal(bond({ ...ev, region:'경기', ecoStatus:pending }).faceWon, null);
  assert.equal(bond({ ...ev, region:'인천', sizeClass:'medium' }).faceWon, 400_000);
  assert.equal(bond({ ...ev, region:'인천', sizeClass:'large' }).faceWon, 1_600_000);
  assert.equal(bond({ ...ev, region:'대구' }).faceWon, 0);
});

test('verified daily bank proceeds and loss rate remain separate from the obligation rate', () => {
  const noBank = bond({});
  assert.equal(noBank.ratePercent, 6);
  assert.equal(noBank.faceWon, 600_000);
  assert.equal(noBank.costWon, null);
  const actual = bond({ bank:{ ...bank, discountPercent:2 } });
  assert.equal(actual.status, '산출');
  assert.equal(actual.discountPercent, null);
  assert.equal(actual.costWon, 50_150);
  const estimate = bond({ bank:{ ...bank, resaleWon:null, discountPercent:'2.45' } });
  assert.equal(estimate.estimated, true);
  assert.equal(estimate.ratePercent, 6);
  assert.equal(estimate.discountPercent, 2.45);
  assert.equal(estimate.costWon, 14_850);
  assert.equal(calculateBankCost(600_000, { ...bank, feeWon:0 }, transferDate).costWon, 50_000);
  for (const change of [{ date:'2027-01-02' }, { source:'' }, { verified:false }, { feeWon:'' }, { resaleWon:600001 },
    { resaleWon:-1 }, { resaleWon:'' }, { resaleWon:null, discountPercent:'-1' }, { resaleWon:null, discountPercent:101 }]) {
    const result = bond({ bank:{ ...bank, ...change } });
    assert.equal(result.faceWon, 600_000);
    assert.equal(result.costWon, null);
    assert.equal(result.status, pending);
  }
});
