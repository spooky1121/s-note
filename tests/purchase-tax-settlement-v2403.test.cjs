'use strict';
// Synthetic saved vehicles, including legacy wire amounts. Exercise production
// calculations directly so a registration-time estimate cannot leak into reports.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
require('../assets/money.js');
require('../assets/custom-cost-model.js');
require('../assets/inventory-interest.js');

const core = fs.readFileSync(path.join(__dirname, '../snote-app-core.js'), 'utf8');
function section(start, end) {
  const from = core.indexOf(start), to = core.indexOf(end, from + 1);
  assert(from >= 0 && to > from, start);
  return core.slice(from, to);
}
const app = vm.createContext({
  window: {}, SnoteCustomCosts: globalThis.SnoteCustomCosts,
  SnoteInventoryInterest: globalThis.SnoteInventoryInterest
});
vm.runInContext([
  section('const COST_FIELDS=', 'let taxonomyDB='),
  section('function normalizeRepairItems(', 'function snote238VehicleIcon('),
  section('function snoteInventoryLendersFor(', 'let snote239InterestPreview='),
  section('function normalizeCosts(', 'function inventoryFinanceTotals('),
  section('function snote177PurchaseMetricValues(', 'function snote177PurchaseSortValue('),
  section('function salePrice(', 'function formatKm('),
  section('function monthMarginStats(', 'function marginComparison(')
].join('\n'), app);

const ownerId = '11111111-1111-4111-8111-111111111111';
const companyId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
function fixture() {
  const saved = (id, amount) => ({
    id, ownerId, moneyUnit:'KRW', status:'판매완료', purchaseAt:'2026-12-30', soldAt:'2027-01-02',
    buy:33_000_000, sell:40_000_000, soldPrice:39_000_000,
    costs:{purchaseFee:91_050, acquisitionTax:amount},
    // An earlier basis must never be used to recompute a stored purchase.
    inventoryAcquisitionTax:{mode:id, basis:'custom', basisWon:38_790_000}
  });
  const legacy = saved('legacy', 177_111);
  delete legacy.inventoryAcquisitionTax;
  return [saved('auto', 344_290), saved('manual', 0), saved('confirmed', 123_457), globalThis.SnoteMoney.storeCar(legacy)];
}

test('purchase cost, expected margin and actual sale margin use the posted amount once after reloading', () => {
  const rows = fixture(), before = structuredClone(rows);
  const amounts = [344_290, 0, 123_457, 177_111];
  for (const [i, raw] of rows.entries()) {
    const money = globalThis.SnoteMoney;
    const wire = JSON.parse(JSON.stringify(money.storeCar(money.car(raw))));
    const car = money.car(wire), direct = 91_050 + amounts[i];
    assert.equal(car.costs.acquisitionTax, amounts[i]);
    assert.deepEqual(car, money.car(raw));
    const metrics = app.snote177PurchaseMetricValues(car);
    assert.equal(metrics.additionalCosts, direct);
    assert.equal(metrics.totalInvestment, 33_000_000 + direct);
    assert.equal(metrics.expectedProfit, 7_000_000 - direct);
    assert.equal(app.inventoryInvestmentOf(car), metrics.totalInvestment);
    assert.equal(app.monthMarginStats('2027-01', [car]).margin, 6_000_000 - direct);
    assert.equal(app.monthMarginStats('2026-12', [car]).margin, 0);
  }
  assert.deepEqual(rows, before);
});

test('purchase-month totals, saved worksheet and income statement keep historical tax independent of sale month', async () => {
  const {buildDealerActivity, mergeDealerActivity} = await import('../assets/monthly-workbook-dealers.js');
  const {createBook} = await import('../assets/monthly-workbook-model.js');
  const {createSource, createDocument, calculate} = await import('../assets/income-settlement-model.js');
  const rows = fixture(), before = structuredClone(rows);
  const report = month => buildDealerActivity({
    companyId, month, key:'fixture', members:[{user_id:ownerId, company_id:companyId, role:'dealer', active:true, display_name:'가상 담당자'}],
    datasets:[{ownerId, dataset:'cars', payload:rows, revision:1}], owners:[{id:ownerId}]
  });
  const month = report('2026-12');
  assert.equal(month.acquisitionTax.amountWon, 644_858);
  assert.equal(month.acquisitionTax.confirmedCount, 4);
  assert.equal(report('2027-01').acquisitionTax.amountWon, 0);
  const book = createBook('2026-12');
  Object.assign(book.dealers[0], {name:'가상 담당자', memo:'저장한 정산', buyFee:25_010});
  const savedBook = structuredClone(book);
  const merged = mergeDealerActivity(book, month, {companyId});
  assert.deepEqual(merged, mergeDealerActivity(book, {...month, acquisitionTax:undefined}, {companyId}));
  assert.deepEqual(book, savedBook);
  const docs = rows.map(row => createDocument(createSource(row)));
  assert.deepEqual(docs.map(doc => doc.cells.D31), [344_290, 0, 123_457, 177_111]);
  const savedDocs = structuredClone(docs);
  for (const doc of docs) calculate(doc);
  assert.deepEqual(docs, savedDocs);
  assert.deepEqual(rows, before);
});

test('the customer transfer estimate uses the sale quote, independently of purchase tax or its mode', async () => {
  const {calculateQuoteTransfer} = await import('../assets/quote-transfer.mjs');
  const fields = {};
  const $ = id => fields[id] ||= {value:'', textContent:''};
  const cars = fixture().map(globalThis.SnoteMoney.car), before = structuredClone(cars);
  let snapshot;
  const quote = vm.createContext({$, cars, SnoteQuoteTransferUI:{snapshot:() => snapshot}});
  vm.runInContext(section('let quoteCarId=null;', 'let snote95DocumentLogoReady'), quote);
  for (const car of cars) {
    quote.car = car;
    vm.runInContext('quoteCarId=car.id;', quote);
    for (const [standardWon, expectedTax] of [[37_000_000, 2_800_000], [44_000_000, 3_080_000]]) {
      const tax = calculateQuoteTransfer({
        saleWon:car.sell, acquiredOn:'2027-01-02', category:'passenger', use:'private',
        standardConfirmed:true, standardWon
      });
      assert.equal(tax.taxWon, expectedTax);
      snapshot = {saleWon:car.sell, taxWon:tax.taxWon, bondWon:80_000, faceWon:900_000,
        evStatus:'가능', versions:tax.versions};
      quote.updateQuoteTotals();
      assert.equal($('quote-bank-car').textContent, '40,000,000');
      assert.equal($('quote-bank-transfer').textContent, (expectedTax + 80_000).toLocaleString('ko-KR'));
      assert.equal($('quote-grand-total').textContent, (car.sell + expectedTax + 80_000).toLocaleString('ko-KR'));
    }
  }
  assert.deepEqual(cars, before);
});
