// Only the 2027 used-vehicle valuation step. Tax rates and relief live in
// inventory-acquisition-tax.js. No date defaults, UI, storage or vehicle lookup.
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SnoteVehicleStandardValue = api;
})(globalThis, function () {
  'use strict';
  const rules = Object.freeze({
    id: 'kr-vehicle-2027-477-v1', from: '2027-01-01', until: '2027-12-31',
    order: '행정안전부훈령 제477호 제27조',
    source: 'https://www.mois.go.kr/frt/bbs/type001/commonSelectBoardArticle.do?bbsId=BBSMSTR_000000000016&nttId=132200',
    sha256: 'ce4a6990692e1383530a891a4b0493b7c29756d49b47e008ef5a564ac9a0bfc4',
    provisionalUnitWon: 10000
  });
  const family = Object.freeze({
    passenger:'passenger', lightPassenger:'passenger', van:'van', lightVan:'van',
    truck:'truck', lightTruck:'truck', motorcycle:'motorcycle'
  });
  // 별표 15 가·나. Column 0 is 1년 미만 on a used vehicle.
  // All entries here and below are signed integers in thousandths.
  const residual = {
    domesticPassenger:[826,725,614,518,437,368,311,262,221,186,157,132,112,94,79,67,63,60,57,53,50],
    importedPassenger:[842,729,605,500,412,340,281,232,172,142,117,97,80,66,54,50,48,46,44,42,40],
    van:[810,726,609,510,426,357,298,250,215,184,157,134,113,96,81,67,58,56,54,52,50],
    truck:[761,671,597,510,426,357,298,259,229,200,172,149,128,110,98,86,65,63,62,60,58],
    businessPassenger:[779,618,348,196,100],
    businessVan:[820,644,514,367,288,215,170,100],
    businessTruck:[702,561,500,377,280,242,172,100],
    motorcycle:[717,562,455,316,215,147,100]
  };
  // 별표 16 가·나. These are annual changes, indexed by elapsed year
  // across the whole vehicle lifetime. A change of use does not reset age.
  const depreciation = {
    domesticPassenger:[-174,-122,-153,-156,-156,-158,-155,-158,-156,-158,-156,-159,-152,-161,-160,-152,-60,-48,-50,-70,-57],
    importedPassenger:[-158,-134,-170,-174,-176,-175,-174,-174,-259,-174,-176,-171,-175,-175,-182,-74,-40,-42,-43,-45,-48],
    businessPassenger:[-221,-207,-437,-437,-490,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],
    van:[-190,-104,-161,-163,-165,-162,-165,-161,-140,-144,-147,-146,-157,-150,-156,-173,-134,-34,-36,-37,-38],
    businessVan:[-180,-215,-202,-286,-215,-253,-209,-412,0,0,0,0,0,0,0,0,0,0,0,0,0],
    truck:[-239,-118,-110,-146,-165,-162,-165,-131,-116,-127,-140,-134,-141,-141,-109,-122,-244,-31,-16,-32,-33],
    businessTruck:[-298,-201,-109,-246,-257,-136,-289,-418,0,0,0,0,0,0,0,0,0,0,0,0,0]
  };
  const validUse = value => value === 'private' || value === 'business';
  function column(kind, origin, use) {
    if (kind === 'motorcycle') return kind;
    if (use === 'business') return {passenger:'businessPassenger', van:'businessVan', truck:'businessTruck'}[kind];
    return kind === 'passenger' ? origin + 'Passenger' : kind;
  }
  // A first registration date, VIN decode, or a model name cannot establish age.
  // Bad/conflicting evidence must not be treated as an absent manufacture year.
  function yearBasis(input) {
    const {acquiredOn,manufactureYear,manufactureYearMonth,modelYear}=input;

    // acquiredOn is the Korean calendar date already selected on the form.
    if (typeof acquiredOn !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(acquiredOn)
        || !Number.isFinite(Date.parse(acquiredOn)) || new Date(acquiredOn).toISOString().slice(0,10) !== acquiredOn)
      throw Error('실제 취득일을 확인해 주세요.');
    if (acquiredOn < rules.from || acquiredOn > rules.until)
      throw Error('2027년 취득분에만 이 기준가격표를 적용할 수 있습니다.');
    const year = Number(acquiredOn.slice(0,4));
    const available=v=>v!==undefined&&v!==null&&v!=='';
    const month=available(manufactureYearMonth)?manufactureYearMonth:'';
    if(typeof month!=='string'||(month&&!/^(19|20)\d{2}-(0[1-9]|1[0-2])$/.test(month)))
      throw Error('제작연월을 확인해 주세요.');
    if(month&&available(manufactureYear)&&month.slice(0,4)!==String(manufactureYear))
      throw Error('차량 정보의 제작연월과 최초 제작연도가 다릅니다.');
    const actual=available(manufactureYear)?manufactureYear:month.slice(0,4);
    const fallback=!available(actual), chosen=fallback?modelYear:actual;
    if(!['string','number'].includes(typeof chosen)||!/^(19|20)\d{2}$/.test(String(chosen))||Number(chosen)>year)
      throw Error(fallback?'제작연도 또는 확인된 모델연도를 입력하세요.':'제작연도를 확인해 주세요.');
    return {yearSource:fallback?'modelYear':'manufactureYear',basisYear:Number(chosen),
      manufactureYear:fallback?null:Number(actual),age:year-Number(chosen)};
  }
  function calculate(input = {}) {
    const {acquiredOn, priceWon, category, origin, use, history, priorUse, annualUses} = input;
    const basis = yearBasis(input), {age}=basis;
    if (!Number.isSafeInteger(priceWon) || priceWon <= 0 || priceWon % 1000 !== 0)
      throw Error('2027년 고시 기준가격을 확인해 주세요. 천원 단위를 원으로 변환한 값이 필요합니다.');
    if (typeof category !== 'string' || !Object.hasOwn(family, category))
      throw Error('이 차종의 잔가율은 관할 등록기관에 확인해 주세요.');
    if (!['domestic','imported'].includes(origin) || !validUse(use))
      throw Error('국산·외산 구분과 등록증상 용도를 확인해 주세요.');
    if (history === 'new') throw Error('신조차는 중고차 잔가율을 적용할 수 없습니다.');
    if (history === 'revived') throw Error('말소부활 차량의 제작연도와 과표를 관할 등록기관에 확인해 주세요.');
    if (history === 'modified') throw Error('구조변경 차량은 훈령 제27조제3항에 따라 변경 기준가격과 실제 증가액을 확인해 주세요.');
    if (!['unchanged','dealer','changed'].includes(history))
      throw Error('차량 용도 이력을 확인해 주세요. 이력이 불명확하면 관할 등록기관에 과표를 확인하세요.');
    const kind = family[category], changed = history === 'changed';
    // The dealer exception concerns the SELLER of an inventory vehicle.
    // The buyer's eligibility for tax relief is independent.
    const appliedUse = history === 'dealer' ? priorUse : use;
    if (!validUse(appliedUse)) throw Error('매매업자가 취득하기 전 사용 용도를 확인해 주세요.');
    let numerator, denominator, rateText, annualPermille;
    if (changed) {
      if (kind === 'motorcycle' || age > 20)
        throw Error('별표 16에 해당 용도 변경 잔가율이 없습니다. 관할 등록기관에 확인해 주세요.');
      if (!Array.isArray(annualUses) || annualUses.length !== age + 1 || !Array.from(annualUses).every(validUse)
          || !annualUses.includes('private') || !annualUses.includes('business') || annualUses[age] !== use)
        throw Error('제작연도부터 취득연도까지 매년 사용한 용도와 마지막 등록 용도를 확인해 주세요.');
      annualPermille = annualUses.map((purpose,i) => depreciation[column(kind,origin,purpose)][i]);
      numerator = annualPermille.reduce((factor,d) => factor * BigInt(1000 + d), 1n);
      denominator = 1000n ** BigInt(annualPermille.length);
      rateText = '0.' + String(numerator).padStart(annualPermille.length * 3,'0').replace(/0+$/,'');
    } else {
      const row = residual[column(kind,origin,appliedUse)];
      if (age >= row.length && kind !== 'motorcycle' && appliedUse !== 'business')
        throw Error('20년 초과 비영업용 차량의 잔가율은 관할 등록기관에 확인해 주세요.');
      // Business and two-wheel rows reach 0.100. See 별표 15 나
      // (이하동일) and the zero subsequent business rates in 별표 16.
      numerator = BigInt(row[Math.min(age,row.length-1)]);
      denominator = 1000n;
      rateText = '0.' + String(numerator).padStart(3,'0');
    }
    // The order gives no vehicle rounding unit. Daegu's 2026 examples
    // support a provisional KRW 10,000 unit. See docs/vehicle-standard-value.md.
    const product = BigInt(priceWon) * numerator;
    const unit = BigInt(rules.provisionalUnitWon);
    const rawWon = Number(product / denominator);
    const standardWon = Number(product / (denominator * unit) * unit);
    if (!standardWon) throw Error('시가표준액 산정 기준을 관할 등록기관에 확인해 주세요.');
    const warning = [
      basis.yearSource==='modelYear' && '제작연도 미상 · 모델연도 적용 기준 확인 필요',
      changed && '용도별 사용 연수는 관할 등록기관 확인 필요',
      product % (denominator * unit) !== 0n && '절사 단위는 관할 등록기관 확인 필요'
    ].filter(Boolean).join(' · ');
    return Object.freeze({
      ruleId:rules.id, sourceSha256:rules.sha256, table:changed ? 16 : 15,
      acquiredOn, ...basis, priceWon, category, origin, use, history, appliedUse,
      ...(changed ? {annualUses:Object.freeze([...annualUses]), annualPermille:Object.freeze(annualPermille)} : {}),
      rate:Number(rateText), rateText, rawWon, standardWon, unitWon:rules.provisionalUnitWon, warning
    });
  }
  return Object.freeze({rules,yearBasis,calculate});
});
