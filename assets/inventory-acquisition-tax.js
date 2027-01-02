// Dealer inventory purchases only. No dependency on quote/retail transfer fees.
(function(root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SnoteInventoryAcquisitionTax = api;
})(globalThis, function() {
  'use strict';
  // Check docs/inventory-acquisition-tax.md before extending or replacing a period.
  const rules = Object.freeze({
    id: 'kr-inventory-2025-v1', reviewedOn: '2027-01-01', from: '2025-01-01',
    inventoryUntil: '2027-12-31', lightUntil: '2027-12-31', electricUntil: '2029-12-31',
    // Applied until another ministry notice replaces the list (owner decision,
    // 2027-01-02). Put that notice's effective day here, as in EV_QUOTE_LIST.
    electricSupersededFrom: null,
    minimumBaseWon: 500000, exemptionWon: 2000000, remainingPercent: 15,
    lightPassengerCapWon: 750000,
    nonBusiness: Object.freeze({passenger:7, van:5, truck:5, special:5, lightPassenger:4, lightVan:4, lightTruck:4}),
    businessRate: 4
  });
  const categories = Object.freeze({
    passenger:'승용', lightPassenger:'경승용', van:'승합', truck:'화물', special:'특수',
    lightVan:'경승합', lightTruck:'경화물'
  });
  // 지방세법 시행령 제18조의3. A corporate ledger alone cannot lower
  // the statutory base of a used vehicle (paragraph 2, proviso).
  const exceptions = Object.freeze({
    damage:'지자체가 인정한 재해·사고 등 피해', publicSale:'국가·지자체 등에서 취득',
    imported:'수입 취득', judgment:'확정판결로 취득가액 증명', auction:'경매·공매 취득'
  });
  const isLight = category => ['lightPassenger','lightVan','lightTruck'].includes(category);
  const validWon = n => Number.isSafeInteger(n) && n >= 0 && n <= 1000000000000;
  function date(value) {
    if (typeof value !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
    const day = new Date(value + 'T00:00:00Z');
    return Number.isFinite(+day) && day.toISOString().slice(0,10) === value;
  }
  function rateFor(category, use) {
    if (typeof category !== 'string' || !Object.hasOwn(categories, category) || !['private','business'].includes(use))
      throw Error('등록증의 법정 차종과 용도를 선택해 주세요.');
    return use === 'business' ? rules.businessRate : rules.nonBusiness[category];
  }
  function actualPrice({priceWon, basis = 'price', basisWon, vatConfirmed, vatWon}) {
    if (basis === 'price') return priceWon;
    if (!['supply','custom'].includes(basis)) throw Error('과세표준 기준을 확인해 주세요.');
    if (basis === 'supply' && vatConfirmed !== true) return priceWon;
    if (!validWon(basisWon) || basisWon === 0)
      throw Error(basis === 'supply' ? '확인한 공급가액을 입력해 주세요.' : '과세표준을 1원 이상 입력해 주세요.');
    if (basis === 'supply' && basisWon > priceWon) throw Error('공급가액은 매입가를 넘을 수 없습니다.');
    if (basis === 'supply' && (!validWon(vatWon) || !vatWon || basisWon + vatWon !== priceWon))
      throw Error('증빙의 실제 부가세와 공급가액 합계가 차대금과 일치해야 합니다.');
    return basisWon;
  }
  function taxBase(input) {
    const {standardWon, noDeclaration, exception} = input;
    if (standardWon != null && (!validWon(standardWon) || !standardWon)) throw Error('시가표준액을 1원 이상 입력해 주세요.');
    if (exception && (typeof exception !== 'string' || !Object.hasOwn(exceptions,exception))) throw Error('법정 예외 사유를 확인해 주세요.');
    if (noDeclaration === true && !exception) {
      if (!standardWon) throw Error('신고가액이 없으면 시가표준액을 입력해 주세요.');
      return {baseWon:standardWon, standardApplied:true};
    }
    const actual = actualPrice(input);
    if (exception && !actual) throw Error('법정 예외 적용 시 실제 취득가격을 입력해 주세요.');
    const standardApplied = !exception && standardWon != null && actual < standardWon;
    return {baseWon:standardApplied ? standardWon : actual, standardApplied};
  }
  // 지방세특례제한법 제66조제4항, 법률 제22178호. A checked
  // eligibility declaration is separate from the statutory maximum.
  function electricCapWon(acquiredOn) {
    if (!date(acquiredOn) || acquiredOn < rules.from || acquiredOn > rules.electricUntil) return 0;
    if (acquiredOn <= '2026-12-31') return 1400000;
    return acquiredOn <= '2027-12-31' ? 900000 : 700000;
  }
  function electricApplies(acquiredOn) {
    return electricCapWon(acquiredOn) > 0 &&
      (rules.electricSupersededFrom === null || acquiredOn < rules.electricSupersededFrom);
  }
  function calculate(input) {
    const {category, use, acquiredOn} = input;
    if (!date(acquiredOn)) throw Error('매입 날짜를 확인해 주세요.');
    if (acquiredOn < rules.from) throw Error('해당 연도의 취득세는 고지세액을 직접 입력해 주세요.');
    if (!validWon(input.priceWon)) throw Error('매입가를 원 단위 정수로 입력해 주세요.');
    const rate = rateFor(category, use), {baseWon, standardApplied} = taxBase(input);
    // gross100 is in hundredths of a won. Compare before rounding; candidates
    // stay in ten-thousandths until the one final floor to a multiple of 10.
    const gross100 = BigInt(baseWon) * BigInt(rate);
    const gross = gross100 * 100n;
    let best = gross, relief = 'none';
    function consider(amount, name) {
      const net = amount < 0n ? 0n : amount;
      if (net < best) { best = net; relief = name; }
    }
    const exempt = gross100 <= BigInt(rules.exemptionWon) * 100n;
    const limited = exempt ? 0n : gross100 * BigInt(rules.remainingPercent);
    if (baseWon <= rules.minimumBaseWon) { best = 0n; relief = 'minimum'; }
    if (input.stock === true && acquiredOn <= rules.inventoryUntil)
      consider(limited, exempt ? 'stockExempt' : 'stock85');
    if (input.electric === true && electricApplies(acquiredOn))
      consider(gross - BigInt(electricCapWon(acquiredOn)) * 10000n, 'electric');
    if (input.lightRelief === true && acquiredOn <= rules.lightUntil) {
      if (category === 'lightPassenger' && use === 'private')
        consider(gross - BigInt(rules.lightPassengerCapWon) * 10000n, 'lightPassenger');
      if (category === 'lightVan' || category === 'lightTruck') consider(limited, 'lightCommercial');
    }
    const ruleId = acquiredOn < '2027-01-01' ? rules.id : 'kr-inventory-2027-v2';
    return Object.freeze({ruleId, acquiredOn, rate, baseWon, standardApplied, gross100:Number(gross100),
      relief, amountWon:Number(best / 100000n * 10n)});
  }
  // The new-purchase screen. Every purchase is dealer stock and there are two
  // bases only: the price paid, or the supply price of a tax invoice. A supply
  // price read from the invoice comes before price / 1.1. The standard value
  // stays the floor of both.
  const purchaseCategories = Object.freeze(['passenger','lightPassenger','van','truck']);
  const supplyOf = priceWon => Number((BigInt(priceWon) * 10n + 5n) / 11n);
  function purchaseEstimate({priceWon, invoice = false, supplyWon = null, standardWon = null, category, use, acquiredOn}) {
    if (!purchaseCategories.includes(category)) throw Error('등록증의 법정 차종을 선택해 주세요.');
    if (!validWon(priceWon) || !priceWon) throw Error('매입가를 입력해 주세요.');
    let basisWon = null, supplySource = null;
    if (invoice === true) {
      if (supplyWon != null) {
        if (!validWon(supplyWon) || !supplyWon) throw Error('세금계산서의 공급가액을 1원 이상 입력해 주세요.');
        if (supplyWon > priceWon) throw Error('공급가액은 부가세를 포함한 매입가를 넘을 수 없습니다.');
      }
      supplySource = supplyWon != null ? 'actual' : 'estimated';
      basisWon = supplyWon ?? supplyOf(priceWon);
    }
    const quote = calculate({priceWon, category, use, acquiredOn, standardWon, stock:true, basis:invoice === true ? 'custom' : 'price', basisWon});
    return Object.freeze({...quote, supplyWon:basisWon, supplySource});
  }
  return Object.freeze({calculate, purchaseEstimate, purchaseCategories, supplyOf, electricCapWon, electricApplies, rateFor, date, validWon, categories, exceptions, isLight, rules});
});
