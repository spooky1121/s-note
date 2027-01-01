// Customer transfer estimates in whole won, before any relief.
export {loadQuoteRenewal} from './quote-ev-tax.mjs?v=2.421';
import {EV_QUOTE_LIST,reviewedQuoteDay,activeQuoteBev,conflictingBevEvidence,ordinaryQuoteBev,evQuoteCapWon,evQuoteDateConflict,evQuoteListCovers} from './quote-ev-tax.mjs?v=2.421';
import policy from './quote-rules/tax.mjs';
const {noncommercial_passenger:passenger, noncommercial_light:light,
  noncommercial_van_truck_special:other, commercial} = policy.ratesBp;
const rates = Object.freeze({
  passenger, van:other, truck:other, special:other, lightPassenger:light, lightVan:light, lightTruck:light
});
const taxVersions = Object.freeze({
  taxRuleId: 'kr-customer-transfer-2027-v1', taxReferenceDate:policy.taxReferenceDate, taxSha256:policy.taxSha256,
  priceNotice: null, priceSha256: null, valuationRuleId: null, valuationSha256: null
});
const validUse = use => use === 'private' || use === 'business';
const positiveWon = amount => Number.isSafeInteger(amount) && amount > 0;
const registrationError = '등록증의 차종과 법정 용도를 확인해 주세요.';
const exceptionError = '법정 예외에 해당하면 과세표준과 세액을 관할 등록기관에 별도로 확인해 주세요.';

function rateFor({ category, use }) {
  if (typeof category !== 'string' || !Object.hasOwn(rates, category) || !validUse(use)) return null;
  return (use === 'business' ? commercial : rates[category]) / 100;
}

// A result belongs to the registration evidence used at request time. Changing
// the sale or VAT alone is safe and does not require a second price query.
const evidence = new WeakMap();
const fields = ['acquiredOn', 'category', 'use', 'origin', 'history', 'priorUse',
  'manufactureYear', 'manufactureYearMonth', 'modelYear', 'make', 'format', 'name',
  'model', 'fuel', 'generation', 'grade', 'subgrade'];
function stillCurrent(lookup, input) {
  const saved = evidence.get(lookup);
  if (!saved || !fields.every(key => saved[key] === input[key])) return false;
  return saved.history !== 'changed' || (Array.isArray(input.annualUses)
    && saved.annualUses.length === input.annualUses.length
    && saved.annualUses.every((use, i) => input.annualUses[i] === use));
}

export async function lookupQuoteStandard(input = {}, bridge = globalThis.snoteVehicleTaxonomyBridge) {
  const prices = globalThis.SnoteVehiclePriceLookup;
  const values = globalThis.SnoteVehicleStandardValue;
  const hold = reason => ({ ok: false, reason, standardWon: null, valuation: null, row: null, versions: taxVersions });
  if (input.legalException) return hold(exceptionError);
  if (!rateFor(input)) return hold(registrationError);
  if (input.category === 'special') return hold('특수차의 시가표준액은 관할 등록기관에 확인해 주세요.');
  if (!prices || !values || !bridge) return hold('고시 기준가격 조회를 사용할 수 없습니다.');

  const data = Object.fromEntries(fields.map(key => [key, input[key]]));
  if (Array.isArray(input.annualUses)) data.annualUses = [...input.annualUses];
  try {
    values.yearBasis(data);
  } catch (error) {
    return hold(error.message);
  }
  if (data.manufactureYearMonth && data.manufactureYearMonth > data.acquiredOn.slice(0, 7))
    return hold('제작연월이 취득일보다 늦습니다.');
  if (!['unchanged', 'dealer', 'changed'].includes(data.history)
      || (data.history === 'dealer' && !validUse(data.priorUse)))
    return hold('용도 이력과 매매업자 취득 전 용도를 확인해 주세요.');
  if (!['domestic', 'imported'].includes(data.origin) || !data.make || !data.name || !data.format)
    return hold('국산·외산 구분과 등록증의 제작사, 차명, 형식을 확인해 주세요.');
  if (/^(1003|TAM52CW-B-4-G7A)$/i.test(String(data.format).trim()))
    return hold('이 형식의 시가표준액은 관할 등록기관에 확인해 주세요.');

  let row;
  try {
    const query = { ...data, year: prices.source.year };
    if (data.model) {
      // The shared fallback checks that the format is missing before accepting
      // a unique exact model. Never apply a probable trim or suggested row.
      const { result, decision } = await prices.purchaseLookup(query, bridge, values.rules, data);
      row = decision.method === 'model' ? decision.row : result.match;
    } else {
      row = (await prices.verifiedSearch(query, bridge, values.rules, data)).match;
    }
  } catch {
    return hold('고시 기준가격과 잔가율 자료를 검증할 수 없습니다.');
  }
  if (!row) return hold('등록증과 일치하는 고시 기준가격을 하나로 확인할 수 없습니다.');
  let valuation;
  try {
    valuation = values.calculate({ ...data, priceWon: row.priceWon });
  } catch (error) {
    return hold(error.message);
  }
  // The DB also provides a second precomputed amount for fixed-use rows.
  if (row.standards && valuation.table === 15 &&
      row.standards[valuation.appliedUse]?.[Math.min(20,valuation.age)] !== valuation.standardWon)
    return hold('저장된 시가표준액과 잔가율 계산 결과가 다릅니다. 등록기관에 확인해 주세요.');
  const versions = Object.freeze({
    ...taxVersions, priceNotice: prices.source.notice, priceSha256: prices.source.sha256,
    valuationRuleId: valuation.ruleId, valuationSha256: valuation.sourceSha256
  });
  const result = Object.freeze({
    ok: true, reason: valuation.warning || '고시 기준가격과 잔가율을 적용했습니다.',
    standardWon: valuation.standardWon, valuation, row: Object.freeze({ ...row }), versions
  });
  evidence.set(result, data);
  return result;
}

export function calculateQuoteTransfer(input = {}, lookup = null) {
  const { acquiredOn, saleWon, vatConfirmed, standardConfirmed } = input;
  const result = {
    ok: false, baseWon: null, baseSource: null, netSaleWon: null, vatWon: null,
    standardWon: null, standardSource: null, ratePercent: null, taxWon: null, versions: taxVersions
  };
  const hold = reason => ({ ...result, reason });
  if (input.legalException) return hold(exceptionError);
  if (typeof acquiredOn !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(acquiredOn)
      || !Number.isFinite(Date.parse(acquiredOn)) || new Date(acquiredOn).toISOString().slice(0, 10) !== acquiredOn)
    return hold('고객의 취득일을 확인해 주세요.');
  result.ratePercent = rateFor(input);
  if (!result.ratePercent) return hold(registrationError);
  if (!positiveWon(saleWon)) return hold('고객의 실제 매매가를 원 단위로 입력해 주세요.');
  const vatWon = vatConfirmed === true ? input.vatWon : 0;
  if (vatConfirmed === true && (!positiveWon(vatWon) || vatWon >= saleWon))
    return hold('증빙한 부가세액은 0원보다 크고 실제 매매가보다 작아야 합니다.');
  result.vatWon = vatWon;
  result.netSaleWon = saleWon - vatWon;

  if (lookup?.ok) {
    if (!stillCurrent(lookup, input)) return hold('차량 정보와 취득일에 맞춰 시가표준액을 다시 조회해 주세요.');
    result.standardWon = lookup.standardWon;
    result.standardSource = 'official';
    result.versions = lookup.versions;
  } else if (standardConfirmed === true && positiveWon(input.standardWon)) {
    result.standardWon = input.standardWon;
    result.standardSource = 'confirmed';
  } else {
    return hold(lookup?.reason || '시가표준액을 조회하거나 관할 등록기관에서 확인한 금액을 입력해 주세요.');
  }

  const useStandard = result.standardWon > result.netSaleWon;
  result.baseWon = Math.max(result.netSaleWon, result.standardWon);
  result.baseSource = useStandard ? 'standard' : 'sale';
  const unit = BigInt(policy.roundingWon);
  result.taxWon = Number(BigInt(result.baseWon) * BigInt(result.ratePercent) / (100n * unit) * unit);
  let reason = useStandard ? '실제 취득가액보다 높은 시가표준액 적용'
    : vatWon ? '증빙한 부가세를 제외한 실제 취득가액 적용' : '실제 매매가 적용';
  if (lookup?.ok && lookup.valuation.warning) reason += ' · ' + lookup.valuation.warning;
  return { ...result, ok: true, reason };
}

// Only a unique, active BEV registry record in the verified legal period
// can reduce the customer quote. A reference price match is insufficient.
export function quoteRelief(input, eco, grossWon, manualEV = false, ecoVersion, renewal) {
  const {acquiredOn,technology,category,use} = input;
  if (technology === 'BEV' && evQuoteDateConflict(acquiredOn,input.transferDate)) {
    return {eco:{...eco,status:'확인 필요',dateConflict:true,
      reason:'이전등록일이 고객 취득일보다 빠릅니다. 두 날짜를 확인해 주세요.'},discountWon:0};
  }
  // An inferred registration is a draft even if the inferred name happens
  // to select a unique certified row. Never promote it via a catalog match.
  if (technology === 'BEV' && input.registrationCompared === false) {
    return {eco:{status:'확인 필요',pendingComparison:true,
      reason:'등록증 원본 대조 전에는 전기차 감면을 적용하지 않습니다.'},discountWon:0};
  }
  const capWon = evQuoteCapWon(acquiredOn);
  const through = reviewedQuoteDay(ecoVersion,renewal);
  const identified = capWon > 0 && !!through &&
    technology === 'BEV' && category === 'passenger' && use === 'private' &&
    activeQuoteBev(eco,acquiredOn) && !input.legalException &&
    ordinaryQuoteBev(input.make,input.name) && !conflictingBevEvidence(input,acquiredOn);
  if (identified && evQuoteListCovers(acquiredOn,ecoVersion,renewal)) {
    const source = acquiredOn < '2027-01-01' ? '지방세특례제한법 제66조제4항 (2026)' :
      '지방세특례제한법 제66조제4항 (법률 제22178호)';
    return {eco:{...eco,status:'확정',reviewedThrough:through,source:eco.source+' · '+source+' · 산업통상부고시 제'+EV_QUOTE_LIST.notice+'호 · 목록 확인일 '+through,
        reason:manualEV ? '직접 입력한 감면을 사용합니다.' : '인증 제원·취득일·감면 기준 일치'},
      discountWon:!manualEV && positiveWon(grossWon) ? Math.min(grossWon,capWon) : 0};
  }
  // A projection is never used for printed lines, stored tax or totals.
  // Check that the vehicle is listed both at review and at acquisition.
  if (identified && !manualEV && acquiredOn > through && activeQuoteBev(eco,through) && positiveWon(grossWon)) {
    return {eco:{...eco,status:'유력',reason:'고시 재대조 전 · 감면 미적용',
      projection:{asOf:through,taxWon:grossWon-Math.min(grossWon,capWon)}},discountWon:0};
  }
  if (eco.status === '가능' || eco.status === '유력')
    eco = {...eco,status:'유력',reason:'감면 요건 또는 적용 기간 미확정 · 감면 미적용'};
  return {eco,discountWon:0};
}
