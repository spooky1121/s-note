'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const tax = require('../assets/inventory-acquisition-tax.js');
require('../assets/money.js');

const purchase = Object.freeze({
  priceWon: 33_000_000, category: 'passenger', use: 'private',
  stock: true, acquiredOn: '2026-12-30'
});
const estimate = overrides => tax.calculate(Object.freeze({...purchase, ...overrides}));

test('all eight reported payments agree with the invoice amounts in KRW', () => {
  for (const [priceWon, expected] of [
    [32_790_000, 344_290], [34_790_000, 365_290], [35_790_000, 375_790],
    [38_790_000, 407_290], [33_000_000, 346_500], [28_500_000, 0], [29_000_000, 304_500]
  ]) {
    const result = estimate({priceWon});
    assert.equal(result.rate, 7);
    assert.equal(result.amountWon, expected, String(priceWon));
  }
  const light = estimate({priceWon: 7_000_000, category: 'lightPassenger'});
  assert.equal(light.rate, 4);
  assert.equal(light.amountWon, 0);
});

test('compare the unrounded gross tax with KRW 2 million, then apply 15% to the entire gross', () => {
  for (const [category, lastExempt, grossHundredths] of [
    ['passenger', 28_571_428, 199_999_996],
    ['truck', 40_000_000, 200_000_000],
    ['lightPassenger', 50_000_000, 200_000_000]
  ]) {
    const edge = estimate({category, priceWon: lastExempt});
    assert.equal(edge.gross100, grossHundredths);
    assert.equal(edge.relief, 'stockExempt');
    assert.equal(edge.amountWon, 0);
    const over = estimate({category, priceWon: lastExempt + 1});
    assert.equal(over.relief, 'stock85');
    assert.equal(over.amountWon, 300_000);
  }
  assert.equal(estimate({priceWon: 28_571_429}).gross100, 200_000_003);
  // Gross 2,000,066.67 × 15% reaches 300,010.0005. Rounding gross first loses 10 won.
  assert.equal(estimate({priceWon: 28_572_380}).amountWon, 300_000);
  assert.equal(estimate({priceWon: 28_572_381}).amountWon, 300_010);
  assert.equal(estimate({priceWon: 1_000_000_000_000}).amountWon, 10_500_000_000);
});

test('legal vehicle category and use determine the rate regardless of name and fuel', () => {
  for (const [category, rate] of Object.entries({
    passenger: 7, van: 5, truck: 5, special: 5, lightPassenger: 4, lightVan: 4, lightTruck: 4
  })) {
    const input = {category, stock: false, model: '경차', fuel: '전기', priceWon: 60_000_000};
    assert.equal(estimate(input).amountWon, 600_000 * rate);
    assert.equal(estimate({...input, use: 'business'}).amountWon, 2_400_000);
  }
  assert.equal(estimate({stock: false, priceWon: 500_000}).amountWon, 0);
  assert.equal(estimate({stock: false, priceWon: 500_001}).amountWon, 35_000);
});

test('full purchase price is the default and the verified supply price is never inferred', () => {
  const supply = {basis: 'supply', basisWon: 30_000_000, vatWon: 3_000_000, vatConfirmed: true};
  const full = estimate({...supply, basis: 'price'});
  assert.equal(full.baseWon, 33_000_000);
  assert.equal(full.amountWon, 346_500);
  assert.equal(estimate(supply).amountWon, 315_000);
  for (const vatConfirmed of [undefined, false, 1, 'true']) {
    assert.deepEqual(estimate({...supply, vatConfirmed}), full);
    assert.equal(estimate({basis:'supply', vatConfirmed, standardWon:34_790_000}).amountWon,365_290);
  }
  assert.throws(() => estimate({...supply, basisWon: 33_000_001}), /공급가액/);
  assert.equal(estimate({basis: 'custom', basisWon: 28_500_000}).amountWon, 0);
  assert.equal(estimate({basis: 'custom', basisWon: 34_790_000}).amountWon, 365_290);
});

test('VAT requires the actual documented amounts, and never reduces a statutory floor', () => {
  const proof = {basis:'supply', basisWon:32_790_000, vatWon:210_000, vatConfirmed:true};
  assert.equal(estimate(proof).amountWon, 344_290);
  for (const vatWon of [undefined, 0, 210_001, -1, 210_000.1])
    assert.throws(() => estimate({...proof,vatWon}), /부가세/);
  assert.equal(estimate({...proof,standardWon:33_000_000}).baseWon,33_000_000);
});

test('standard value, no reported price and verified statutory exceptions', () => {
  for (const [priceWon, baseWon, amountWon] of [
    [27_000_000, 30_000_000, 315_000],
    [35_790_000, 35_790_000, 375_790]
  ]) {
    const actual = estimate({priceWon, standardWon:30_000_000, acquiredOn:'2027-01-01'});
    assert.equal(actual.baseWon, baseWon);
    assert.equal(actual.standardApplied, priceWon < 30_000_000);
    assert.equal(actual.amountWon, amountWon);
  }
  const standardWon = 34_790_000;
  assert.equal(estimate({standardWon}).amountWon,365_290);
  assert.equal(estimate({standardWon, basis:'custom',basisWon:1_000_000}).baseWon,standardWon);
  assert.equal(estimate({standardWon:31_000_000}).baseWon,33_000_000);
  assert.equal(estimate({noDeclaration:true,standardWon:31_000_000}).baseWon,31_000_000);
  assert.throws(() => estimate({noDeclaration:true}),/시가표준액/);
  assert.throws(() => estimate({standardWon:-1}),/시가표준액/);
  for (const exception of ['ledger', true, 'other', ['auction']])
    assert.throws(() => estimate({standardWon,exception}),/법정 예외/);
  for (const exception of Object.keys(tax.exceptions)) {
    assert.equal(estimate({standardWon,exception}).baseWon,33_000_000);
    assert.equal(estimate({noDeclaration:true,standardWon,exception}).standardApplied,false);
  }
});

test('use the acquisition day and only the most favorable eligible relief', () => {
  assert.throws(() => estimate({acquiredOn: '2024-12-31'}), /직접 입력/);
  for (const acquiredOn of ['2025-01-01', '2027-12-31']) {
    assert.equal(estimate({acquiredOn}).amountWon, 346_500);
  }
  assert.equal(estimate({acquiredOn: '2028-01-01'}).amountWon, 2_310_000);
  const electric = {electric: true, acquiredOn: '2026-12-31'};
  assert.equal(estimate(electric).relief, 'stock85');
  assert.equal(estimate(electric).amountWon, 346_500);
  assert.equal(estimate({...electric, priceWon: 28_500_000}).amountWon, 0);
  assert.equal(estimate({...electric, stock: false}).amountWon, 910_000);
  assert.equal(estimate({...electric, stock: false, acquiredOn: '2027-01-01'}).amountWon, 1_410_000);
  assert.equal(estimate({...electric, stock: false, acquiredOn: '2027-01-02'}).amountWon, 1_410_000);
  assert.equal(estimate({...electric, stock: false, acquiredOn: '2027-12-31'}).amountWon, 1_410_000);
  assert.equal(estimate({...electric, stock: false, acquiredOn: '2028-01-01'}).amountWon, 1_610_000);
  assert.equal(estimate({...electric, stock: false, acquiredOn: '2030-01-01'}).amountWon, 2_310_000);
  assert.equal(estimate({...electric, stock: false, acquiredOn: '2027-01-01',priceWon:12000000}).amountWon, 0);
  assert.equal(estimate({...electric, acquiredOn: '2027-01-01'}).amountWon, 346_500);
  const light = {category: 'lightPassenger', stock: false, lightRelief: true, priceWon: 40_000_000};
  assert.equal(estimate(light).amountWon, 850_000);
  assert.equal(estimate({...light, ...electric}).relief, 'electric');
  assert.equal(estimate({...light, ...electric}).amountWon, 200_000);
  assert.equal(estimate({...light, use: 'business'}).amountWon, 1_600_000);
  assert.equal(estimate({...light, acquiredOn: '2027-12-31'}).amountWon, 850_000);
  assert.equal(estimate({...light, acquiredOn: '2028-01-01'}).amountWon, 1_600_000);
  for (const category of ['lightVan', 'lightTruck']) {
    assert.equal(estimate({...light, category}).amountWon, 0);
    assert.equal(estimate({...light, category, priceWon: 60_000_000}).amountWon, 360_000);
  }
});

test('invalid amounts, dates and missing registration details cannot silently trigger an estimate', () => {
  for (const value of [undefined, null, '', '33,000,000', -1, 0.1, NaN, Infinity, 1_000_000_000_001]) {
    assert.throws(() => estimate({priceWon: value}));
    for (const basis of ['custom', 'supply']) {
      assert.throws(() => estimate({basis, basisWon: value, vatConfirmed: true}));
    }
  }
  for (const acquiredOn of [undefined, '', '2025-02-29', '2026-13-01', '2026-2-03', '2026-03-01T00:00:00Z']) {
    assert.throws(() => estimate({acquiredOn}), /날짜/);
  }
  for (const invalid of [
    {category: ['passenger']}, {category: undefined, model: '승용차', fuel: '전기'}, {category: 'toString'}, {category: 'unknown'},
    {use: undefined}, {use: 'dealer'}, {basis: 'guess'}, {basis: 'custom', basisWon: 0}
  ]) assert.throws(() => estimate(invalid));
});

test('stored vehicle costs round-trip in integer KRW including a manual amount and an explicit zero', () => {
  const {storeCar, car} = globalThis.SnoteMoney;
  for (const acquisitionTax of [estimate({priceWon: 32_790_000}).amountWon, 0, 344_297]) {
    const original = {moneyUnit: 'KRW', buy: 32_790_000, costs: {acquisitionTax, purchaseFee: 91_050}};
    const wire = JSON.parse(JSON.stringify(storeCar(original)));
    assert.deepEqual(car(wire), original);
  }
});

test('2027 reported paid tax is independent of the estimate, including two different payments for 34,790,000', () => {
  const calculate = (priceWon, values={}) => estimate({priceWon,acquiredOn:'2027-01-01',...values}).amountWon;
  for (const [price, paid, expected, difference] of [
    [32_790_000,344_290,344_290,0], [38_790_000,407_290,407_290,0],
    [35_790_000,375_790,375_790,0], [34_790_000,365_290,365_290,0],
    [34_790_000,336_870,365_290,28_420]
  ]) {
    const costs = Object.freeze({acquisitionTax:paid});
    const actual = calculate(price);
    assert.equal(actual,expected);
    assert.equal(actual-costs.acquisitionTax,difference);
    assert.equal(costs.acquisitionTax,paid);
  }
  for(const [price,amount] of [[33_000_000,346_500],[28_500_000,0],[28_600_000,300_300],
    [32_082_857,336_860],[32_082_858,336_870],[32_083_809,336_870],[32_083_810,336_880]])
    assert.equal(calculate(price),amount);
  const invoice={basis:'supply',vatConfirmed:true,basisWon:30_000_000,vatWon:3_000_000};
  assert.equal(calculate(33_000_000,invoice),315_000);
  assert.equal(calculate(34_790_000,{...invoice,basisWon:31_627_273,vatWon:3_162_727}),332_080);
  assert.equal(calculate(33_000_000,{...invoice,standardWon:31_000_000}),325_500);
});

test('the EV limits agree with retail law, separately from stock eligibility and verification', async()=>{
  const {EV_QUOTE_LIST,evQuoteCapWon}=await import('../assets/quote-ev-tax.mjs');
  assert.equal(tax.rules.electricSupersededFrom,EV_QUOTE_LIST.supersededFrom);
  for (const d of ['2026-12-31','2027-01-01','2027-12-31','2028-01-01','2029-12-31','2030-01-01','2027-02-29']){
    assert.equal(tax.electricCapWon(d),evQuoteCapWon(d),d);
    assert.equal(tax.electricApplies(d),evQuoteCapWon(d)>0,d);
  }
  const d='2027-01-01';
  for(const priceWon of [28571428,28571429,33000000,47000000]){
    const calc=(stock,electric)=>estimate({priceWon,stock,electric,acquiredOn:d}).amountWon;
    assert.equal(calc(true,true),Math.min(calc(true,false),calc(false,true)));
    assert.equal(calc(false,'likely'),calc(false,false));
  }
});

const fresh = overrides => tax.purchaseEstimate(Object.freeze({priceWon:34_790_000, category:'passenger', use:'private', acquiredOn:'2027-01-02', ...overrides}));

test('a new purchase is estimated from its price, or from its supply price with a tax invoice', () => {
  const plain = fresh(), invoiced = fresh({invoice:true});
  assert.deepEqual([plain.amountWon, plain.baseWon, plain.supplySource], [365_290, 34_790_000, null]);
  assert.deepEqual([invoiced.amountWon, invoiced.baseWon, invoiced.supplySource], [332_080, 31_627_273, 'estimated']);
  // The printed supply price comes first, and only with an invoice.
  assert.deepEqual([fresh({invoice:true, supplyWon:30_000_000}).amountWon, fresh({invoice:true, supplyWon:30_000_000}).supplySource], [315_000, 'actual']);
  assert.equal(fresh({supplyWon:30_000_000}).amountWon, 365_290);
  assert.equal(fresh({invoice:true, supplyWon:34_790_000}).amountWon, 365_290);
  for (const supplyWon of [0, -1, 1.5, 34_790_001, NaN]) assert.throws(() => fresh({invoice:true, supplyWon}), /공급가액/);
  for (const priceWon of [0, null, -1, NaN]) assert.throws(() => fresh({priceWon}), /매입가/);
  // Price / 1.1 to the nearest won, for every remainder.
  for (let priceWon = 1_000_000; priceWon < 1_000_022; priceWon++) assert.equal(tax.supplyOf(priceWon), Math.round(priceWon / 1.1));
});

test('the standard value is the floor of both new-purchase bases', () => {
  for (const [input, base, applied] of [[{standardWon:30_000_000}, 34_790_000, false], [{standardWon:36_000_000}, 36_000_000, true],
    [{invoice:true, standardWon:33_000_000}, 33_000_000, true], [{invoice:true, standardWon:31_627_273}, 31_627_273, false],
    [{invoice:true, supplyWon:20_000_000, standardWon:25_000_000}, 25_000_000, true]]) {
    const quote = fresh(input);
    assert.deepEqual([quote.baseWon, quote.standardApplied], [base, applied], JSON.stringify(input));
  }
  assert.throws(() => fresh({standardWon:0}), /시가표준액/);
});

test('each offered type and use keeps its statutory rate, edge and 15 percent rule', () => {
  assert.deepEqual([...tax.purchaseCategories], ['passenger','lightPassenger','van','truck']);
  for (const [category, use, rate] of [['passenger','private',7],['lightPassenger','private',4],['van','private',5],['truck','private',5],
    ['passenger','business',4],['lightPassenger','business',4],['van','business',4],['truck','business',4]]) {
    const edge = Math.floor(200_000_000 / rate);
    const last = fresh({category, use, priceWon:edge}), next = fresh({category, use, priceWon:edge + 1});
    assert.deepEqual([last.rate, last.amountWon, last.relief, next.amountWon, next.relief], [rate, 0, 'stockExempt', 300_000, 'stock85'], category + use);
  }
  // The same edge reached through price / 1.1.
  assert.equal(fresh({invoice:true, priceWon:31_428_571}).amountWon, 0);
  assert.equal(fresh({invoice:true, priceWon:31_428_572}).amountWon, 300_000);
  for (const category of ['special','lightVan','lightTruck','motorcycle','',undefined]) assert.throws(() => fresh({category}), /차종/);
  // Only the last step drops the amount below ten won.
  assert.equal(fresh({priceWon:28_572_381}).amountWon, 300_010);
});
