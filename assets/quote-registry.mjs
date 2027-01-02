// Customer quotes only. Eligibility is an indication, never a tax deduction.
import manifest from './quote-rules/manifest.mjs';
import {evFamily} from './quote-ev-names.mjs?v=2.425';

const check = '확인 필요';
const filenames = { eco: 'environmental_vehicle_registry.csv', bond: 'bond_rules_2027.json' };
const string = value => typeof value === 'string' ? value.normalize('NFKC').trim().replace(/\s+/gu, ' ') : '';
const norm = value => string(value).toUpperCase();
function date(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}
function integer(value, min = 0) {
  if (typeof value === 'string' && /^\d+$/.test(value)) value = Number(value);
  return Number.isSafeInteger(value) && value >= min ? value : null;
}

// Parse the original CSV including BOM, quoted line breaks and doubled quotes.
function* csvRows(raw) {
  const text = raw.replace(/^\uFEFF/, '');
  const field = /(?:"((?:[^"]|"")*)"|([^,"\r\n]*))(,|\r\n?|\n|$)/y;
  let row = [];
  while (field.lastIndex < text.length) {
    const match = field.exec(text);
    if (!match) throw Error('CSV 형식 오류');
    row.push(match[1] === undefined ? match[2] : match[1].replace(/""/g, '"'));
    if (match[3] === ',') continue;
    if (row.length > 1 || row[0].trim()) yield row;
    row = [];
  }
  if (row.length) yield [...row, ''];
}

const ecoColumns = [
  'source_sheet_id', 'technology', 'manufacturer_raw', 'model_raw', 'certified_efficiency_raw', 'efficiency_unit',
  'cc_raw', 'charge_range_km_raw', 'battery_voltage_capacity_raw_V_Ah', 'fuel_cell_peak_kW_raw',
  'front_tire_raw', 'drive_raw', 'effective_date', 'excluded_date', 'source_rows'
];
const fields = {
  BEV: ['voltage', 'capacity', 'rangeKm', 'drive', 'tires'],
  BEV_BUS: ['voltage', 'capacity'],
  HEV: ['cc', 'drive', 'tires'],
  PHEV: ['cc', 'drive', 'tires'],
  FCEV: ['fuelCellKw', 'drive', 'tires'],
  FCEV_BUS_TRUCK: ['fuelCellKw']
};
const efficiencyUnits = {
  BEV: 'km/kWh', BEV_BUS: 'km/kWh', HEV: 'km/L', PHEV: '복합/CS/CD: km/L, km/kWh', FCEV: 'km/kg', FCEV_BUS_TRUCK: 'km/kg'
};
const units = { voltage: 'V', capacity: 'AH', rangeKm: 'KM', cc: 'CC', fuelCellKw: 'KW' };

// Drop formatting zeros only. Do not round certified measurements or convert Ah to kWh.
function measurement(value, unit) {
  const text = typeof value === 'number' ? String(value) : norm(value);
  const match = /^((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s*([A-Z/]*)$/.exec(text);
  if (!match || (match[2] && match[2] !== unit)) return '';
  const digits = match[1].replace(/,/g, '');
  if (!Number.isFinite(Number(digits)) || Number(digits) <= 0) return '';
  return digits.replace(/^0+(?=\d)/, '').replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
}

function identity(v) {
  const tech = v.technology;
  if (!Object.hasOwn(fields, tech)) return null;
  const values = [tech, norm(v.make), norm(v.model)];
  if (tech === 'PHEV') {
    const triple = string(v.efficiency).split(/\s*\/\s*/);
    if (triple.length !== 3) return null;
    values.push(...triple.map(value => measurement(value, '')));
  } else {
    values.push(measurement(v.efficiency, norm(efficiencyUnits[tech])));
  }
  for (const key of fields[tech]) {
    values.push(units[key] ? measurement(v[key], units[key]) : norm(v[key]));
  }
  if (values.some(x => !x || ['-', 'N/A', 'UNKNOWN', '미상', '미확인', check].includes(x))) return null;
  return JSON.stringify(values);
}

// The same BEV under another name. Maker, family and every certified figure
// must agree; only spelling of the drive and tyre columns is unified.
const driveKey = value => {
  const text = norm(value).replace(/\s/g,'');
  if (/^(?:4륜|4WD|AWD|4X4|상시4륜)/.test(text)) return '4';
  if (/^(?:전륜|FWD)|^4[X*]2\(전륜/.test(text)) return 'F';
  return /^(?:후륜|RWD)/.test(text) ? 'R' : '';
};
const tireKey = value => norm(value).replace(/\s/g,'').replace('R/','R');
function familyKey(v) {
  const family = v.technology === 'BEV' && evFamily(v.make,v.model);
  const values = family && [family, measurement(v.efficiency,'KM/KWH'),
    ...['voltage','capacity','rangeKm'].map(key => measurement(v[key],units[key])), tireKey(v.tires)];
  return values && values.every(Boolean) ? JSON.stringify(values) : null;
}

function indexEco(raw) {
  const rows = csvRows(raw);
  const header = rows.next().value;
  if (!header || new Set(header).size !== header.length || ecoColumns.some(k => !header.includes(k))) {
    throw Error('환경친화적 자동차 목록 열 확인 필요');
  }
  const byIdentity = new Map(), byFamily = new Map();
  let count = 0, incomplete = 0;
  for (const row of rows) {
    if (row.length !== header.length) throw Error('CSV 열 수 오류');
    const r = Object.fromEntries(header.map((key, i) => [key, row[i].trim()]));
    const { effective_date: effectiveFrom, excluded_date: excludedFrom, technology } = r;
    if (!date(effectiveFrom) || (excludedFrom && (!date(excludedFrom) || excludedFrom <= effectiveFrom))) {
      throw Error('적용일 또는 제외일 오류');
    }
    if (!Object.hasOwn(fields, technology) || r.efficiency_unit !== efficiencyUnits[technology]) {
      throw Error('인증 제원의 연료·단위 확인 필요');
    }
    const battery = r.battery_voltage_capacity_raw_V_Ah.split('/');
    const listed = {
      technology, make: r.manufacturer_raw, model: r.model_raw, efficiency: r.certified_efficiency_raw,
      voltage: battery[0], capacity: battery.length === 2 ? battery[1] : '', rangeKm: r.charge_range_km_raw,
      cc: r.cc_raw, fuelCellKw: r.fuel_cell_peak_kW_raw, drive: r.drive_raw, tires: r.front_tire_raw
    };
    const key = identity(listed);
    count++;
    if (!key) { incomplete++; continue; }
    if (!byIdentity.has(key)) byIdentity.set(key, []);
    byIdentity.get(key).push({
      effectiveFrom, excludedFrom: excludedFrom || null, technology,
      source: filenames.eco + ' · 시트 ' + r.source_sheet_id + ' / 행 ' + r.source_rows
    });
    const related = familyKey(listed);
    if (related) {
      if (!byFamily.has(related)) byFamily.set(related, []);
      // Two IONIQ 5 rows (199, 200) print the tyre size in the drive column.
      byFamily.get(related).push({ ...byIdentity.get(key).at(-1), listedName: string(r.model_raw),
        drive: driveKey(r.drive_raw), noDrive: norm(r.drive_raw) === norm(r.front_tire_raw) });
    }
  }
  if (!byIdentity.size) throw Error('일치 판정에 필요한 제원이 없습니다.');
  return { byIdentity, byFamily, count, incomplete };
}

function matchEco(index, vehicle) {
  const pending = reason => ({ status: check, reason, source: null, effectiveFrom: null, excludedFrom: null });
  if (!index) return pending('환경친화적 자동차 목록 확인 필요');
  if (!date(vehicle?.transferDate)) return pending('이전등록일 확인 필요');
  const key = identity(vehicle);
  if (!key) return pending('제조사·차명과 인증 제원 전체를 확인하세요.');
  if (!fields[vehicle.technology].includes('cc') && vehicle.cc != null && vehicle.cc !== '' && integer(vehicle.cc) !== 0) {
    return pending('동력원과 배기량 확인 필요');
  }
  const rows = index.byIdentity.get(key);
  if (!rows) {
    const drive = driveKey(vehicle.drive);
    const related = drive ? (index.byFamily.get(familyKey(vehicle)) || []).filter(r => r.noDrive || r.drive === drive) : [];
    if (!related.length) return pending('인증 제원이 일치하는 차량을 찾지 못했습니다.');
    const valid = related.filter(r => r.effectiveFrom <= vehicle.transferDate && (!r.excludedFrom || r.excludedFrom > vehicle.transferDate));
    // EV9 (6인승)/(7인승) share every figure. Whichever it is must be listed on
    // that day; if only some of the differently named rows are, hold.
    if (valid.length && valid.length < related.length && new Set(related.map(r => r.listedName)).size > 1)
      return pending('제원이 같은 고시 차명이 여러 개입니다. 고시에 적힌 차명을 정확히 입력하세요.');
    const { drive: _, noDrive, ...row } = valid[0] || related[0];
    row.listedName = [...new Set((valid.length ? valid : related).map(r => r.listedName))].join(' · ');
    return valid.length ? { ...row, status: '가능', reason: '고시 차명 ‘' + row.listedName + '’의 인증 제원과 적용 기간 일치' }
      : { ...row, status: '불가능', reason: '이전등록일이 적용 기간에 해당하지 않습니다.' };
  }
  const active = rows.filter(r => r.effectiveFrom <= vehicle.transferDate && (!r.excludedFrom || r.excludedFrom > vehicle.transferDate));
  // Five Model Y, Polestar 4 and EQS 450 4MATIC SUV entries are printed twice
  // with one name and one set of figures. Either row names the same ordinary passenger car.
  if (active.length > 1 && !familyKey(vehicle)) return pending('같은 제원이 중복 등록되어 있습니다.');
  if (active.length) return { ...active[0], status: '가능', reason: '인증 제원과 적용 기간 일치' };
  return { ...(rows.length === 1 ? rows[0] : { source: filenames.eco, effectiveFrom: null, excludedFrom: null }),
    status: '불가능', reason: '이전등록일이 적용 기간에 해당하지 않습니다.' };
}

// Percentages are decimal percent, e.g. 2.5 means 2.5%. Keep won calculations exact.
const scale = 100_000_000n;
function percent(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const match = /^(\d{1,3})(?:\.(\d{1,6}))?$/.exec(String(value));
  if (!match) return null;
  const n = BigInt(match[1] + (match[2] || '').padEnd(6, '0'));
  return n <= scale ? n : null;
}

const vehicleClasses = ['passenger', 'lightPassenger', 'lightVan', 'lightTruck', 'van', 'truck', 'special'];
const basisPoints = value => Number.isInteger(value) && value >= 0 && value <= 10000;

function indexBonds(raw) {
  const data = typeof raw === 'string' ? JSON.parse(raw) : structuredClone(raw);
  if (data?.registration_type !== 'transfer' || data.currency !== 'KRW' || data.rate_unit !== 'basis_points (100 bp=1%)' ||
      !date(data.dataset_as_of) || !Array.isArray(data.region_rules) || !data.region_rules.length) {
    throw Error('이전등록 공채 자료 형식 오류');
  }
  const byRegion = new Map();
  for (const rule of data.region_rules) {
    const region = string(rule?.region);
    if (!region || byRegion.has(region) || !date(rule.effective_as_of) ||
        (rule.valid_through != null && !date(rule.valid_through)) ||
        !['urban_rail', 'regional_development'].includes(rule.bond_type) ||
        !Array.isArray(rule.source_urls) || !rule.source_urls.length || !rule.source_urls.every(url => string(url)) ||
        !Array.isArray(rule.rates_bp) || rule.rates_bp.length !== 3 || !rule.rates_bp.every(basisPoints)) {
      throw Error('공채 조례 형식 또는 필수 조건 오류');
    }
    byRegion.set(region, rule);
  }
  return { byRegion, count: byRegion.size, asOf: data.dataset_as_of };
}

// Only the explicit predicates in the verified table are supported. Never execute a predicate string.
function satisfies(hint, cc, seats, payload) {
  if (!string(hint)) return false;
  const ton = /^\d+(\.\d{1,6})?$/.test(String(payload)) ? Number(payload) : NaN;
  return hint.split(';').every(condition => {
    switch (condition) {
      case 'not_light': return true; // Light categories are excluded by ordinaryTerms.
      case 'cc>=1000': return cc >= 1000;
      case 'cc>1000': return cc > 1000;
      case 'seats>=11': return seats >= 11;
      case 'payload_ton<0.6': return ton > 0 && ton < 0.6;
      case 'payload_ton>=0.6': return ton >= 0.6;
      case 'payload_ton<=1': return ton > 0 && ton <= 1;
      case 'payload_ton>1': return ton > 1;
      default: return false;
    }
  });
}

function ordinaryTerms(rule, input, cc, seats) {
  const { vehicleClass, usage } = input;
  if (cc === 0 || !['passenger', 'van', 'truck', 'special'].includes(vehicleClass)) return null;
  if (vehicleClass === 'passenger' && usage === 'private') {
    if (seats !== 5 || cc < 1000) return null;
    let bucket;
    if (rule.cc_boundaries === 'exclusive_upper_1600_2000') bucket = cc < 1600 ? 0 : cc < 2000 ? 1 : 2;
    else if (rule.cc_boundaries === 'inclusive_lower_bucket_1600_2000') bucket = cc <= 1600 ? 0 : cc <= 2000 ? 1 : 2;
    else return null;
    return { rate: rule.rates_bp[bucket] };
  }
  if (!Array.isArray(rule.additional_base_rules)) return null;
  const use = usage === 'private' ? 'noncommercial' : 'commercial';
  const applicable = rule.additional_base_rules.filter(r =>
    r.use === use && (r.vehicle_class === vehicleClass ||
      (r.vehicle_class === 'truck_special' && ['truck', 'special'].includes(vehicleClass)) ||
      (r.vehicle_class === 'van_truck_special' && ['van', 'truck', 'special'].includes(vehicleClass))) &&
    satisfies(r.predicate_hint, cc, seats, input.payloadTon));
  const [r] = applicable;
  if (applicable.length !== 1 || r.status !== 'source_verified_base_only' || r.explicit_conditions_required !== true) return null;
  if (basisPoints(r.rate_bp) && r.fixed_krw === undefined) return { rate: r.rate_bp };
  if (integer(r.fixed_krw, 1) && r.rate_bp === undefined) return { fixedWon: integer(r.fixed_krw) };
  return null;
}

function electricTerms(rule, input, cc, seats) {
  const p = rule.ev_policy;
  if (input.ecoStatus !== '가능' || cc !== 0 || !['BEV', 'FCEV'].includes(input.technology) ||
      input.vehicleClass !== 'passenger' || input.usage !== 'private' || !p || p.status || !string(p.source_url)) return null;
  if (p.effective_through != null && (!date(p.effective_through) || input.transferDate > p.effective_through)) return null;
  if (rule.region_key === 'SEOUL' && seats <= 6 && basisPoints(p.base_noncommercial_passenger_seats_le_6_bp) &&
      integer(p.cap_face_krw, 1) && date(p.effective_through)) {
    return { rate: p.base_noncommercial_passenger_seats_le_6_bp, cap: p.cap_face_krw, source: p.source_url };
  }
  if (!Array.isArray(p.technology) || !p.technology.includes(input.technology)) return null;
  if (rule.region_key === 'GYEONGGI' && p.face_amount === 0) return { exempt: true, source: p.source_url };
  if (rule.region_key === 'INCHEON' && p.class_required === true && ['medium', 'large'].includes(input.sizeClass) &&
      integer(p.face_amount_reduction_cap_krw, 1) && date(p.effective_through)) {
    return { rate: input.sizeClass === 'medium' ? p.class_medium_bp : p.class_large_bp,
      cap: p.face_amount_reduction_cap_krw, source: p.source_url };
  }
  return null;
}

// Keep basis points until after subtracting the legal cap and applying the local rounding rule.
function faceAmount(terms, baseWon, rounding) {
  const scale = 10000n;
  const full = terms.fixedWon ? BigInt(terms.fixedWon) * scale : BigInt(baseWon) * BigInt(terms.rate);
  const reduced = full - BigInt(terms.cap ?? 0) * scale;
  if (reduced <= 0n) return 0;
  if (rounding === 'floor5000') return Number(reduced / (5000n * scale) * 5000n);
  if (rounding === 'floor10000') return Number(reduced / (10000n * scale) * 10000n);
  if (rounding === 'nearest5000_min5000') {
    const amount = (reduced + 2500n * scale) / (5000n * scale) * 5000n;
    return Number(amount || 5000n);
  }
  return null;
}

const unknownBank = { costWon: null, discountPercent: null, resaleWon: null, feeWon: null, estimated: false, bankSource: null };

export function calculateBankCost(faceWon, bank, transferDate) {
  const pending = reason => ({ ...unknownBank, status: check, reason });
  faceWon = integer(faceWon);
  if (faceWon === null) return pending('공채 매입액 확인 필요');
  if (faceWon === 0) return { ...unknownBank, costWon: 0, status: '산출', reason: '매입액 없음' };
  const feeWon = integer(bank?.feeWon);
  if (!date(transferDate) || bank?.verified !== true || bank.date !== transferDate || !string(bank.source) || feeWon === null) {
    return pending('이전등록일의 은행 매도대금·수수료 확인 필요');
  }
  const estimated = bank.resaleWon == null || bank.resaleWon === '';
  let resaleWon = integer(bank.resaleWon);
  let discountPercent = null;
  if (estimated) {
    const discount = percent(bank.discountPercent);
    if (discount === null) return pending('은행 당일 할인율 확인 필요');
    const loss = BigInt(faceWon) * discount;
    if (loss % scale) return pending('원 미만 금액의 은행 처리 기준 또는 실제 매도대금 확인 필요');
    resaleWon = faceWon - Number(loss / scale);
    discountPercent = Number(bank.discountPercent);
  }
  if (resaleWon === null || resaleWon > faceWon || !Number.isSafeInteger(faceWon - resaleWon + feeWon)) {
    return pending('은행 매도대금과 수수료 확인 필요');
  }
  return { status: '산출', reason: estimated ? '은행 당일 할인율 기준 추정' : '은행 실제 매도대금 기준',
    costWon: faceWon - resaleWon + feeWon, estimated, discountPercent, resaleWon, feeWon, bankSource: string(bank.source) };
}

// Match only the leading province/city. A bare 광주 can also mean 경기도 광주시.
const districts = new Map([
  ['서울특별시', '서울'], ['부산광역시', '부산'], ['인천광역시', '인천'], ['대구광역시', '대구'],
  ['대전광역시', '대전'], ['울산광역시', '울산'], ['세종특별자치시', '세종'], ['경기도', '경기'],
  ['강원특별자치도', '강원'], ['충청북도', '충북'], ['충청남도', '충남'], ['전북특별자치도', '전북'],
  ['광주광역시', '전남광주통합특별시'], ['전라남도', '전남광주통합특별시'], ['전남', '전남광주통합특별시'],
  ['경상북도', '경북'], ['경상남도', '경남(창원 포함)'], ['경남', '경남(창원 포함)'], ['제주특별자치도', '제주']
]);

function calculateBond(index, input) {
  const { region, transferDate, vehicleClass, usage, ecoStatus, technology } = input;
  const province = string(region).split(' ')[0];
  const rule = index?.byRegion.get(string(region)) || index?.byRegion.get(districts.get(province) || province);
  const result = {
    ...unknownBank, faceWon: null, baseWon: null, ratePercent: null,
    source: rule?.source_urls[0] ?? null, bondType: rule ? (rule.bond_type === 'urban_rail' ? '도시철도채권' : '지역개발채권') : null
  };
  const pending = reason => ({ ...result, status: check, reason });
  if (!rule || rule.basic_rule_status !== 'verified_base') return pending('사용본거지의 이전등록 공채 조례 확인 필요');
  if (!date(transferDate) || transferDate < index.asOf || transferDate < rule.effective_as_of ||
      transferDate > '2027-12-31' || (rule.valid_through && transferDate > rule.valid_through)) {
    return pending('이전등록일에 유효한 공채 조례 확인 필요');
  }
  const cc = integer(input.cc), seats = integer(input.seats, 1);
  if (!vehicleClasses.includes(vehicleClass) || !['private', 'business'].includes(usage) || cc === null || !seats) {
    return pending('차종·용도·배기량·승차정원 확인 필요');
  }
  let terms;
  if (rule.other_class_policy === 'all_automobile_transfer_no_obligation_within_rule_validity' &&
      rule.cc_boundaries === 'all_cc' && rule.rates_bp.every(bp => bp === 0) &&
      rule.ev_policy === 'same_no_automobile_transfer_obligation') {
    terms = { exempt: true };
  } else if (input.specialCase) {
    return pending('리스·렌트 또는 특례의 조례 적용 조건 확인 필요');
  } else if (ecoStatus === '일반' && technology === 'ordinary') {
    terms = ordinaryTerms(rule, input, cc, seats);
  } else {
    terms = electricTerms(rule, input, cc, seats);
  }
  if (!terms) return pending('해당 차량의 매입 의무·감면 및 예외 조례 확인 필요');
  if (terms.source) result.source = terms.source;
  if (!terms.exempt && !terms.fixedWon && !basisPoints(terms.rate)) return pending('지역별 공채 매입률 확인 필요');
  result.ratePercent = terms.rate == null ? null : terms.rate / 100;
  result.exempt = terms.exempt || terms.rate === 0;
  result.reductionCapWon = terms.cap ?? null;
  result.rounding = rule.face_rounding;
  if (result.exempt) return { ...result, faceWon: 0, costWon: 0, status: '산출', reason: '조례상 매입 의무 없음' };
  if (!terms.fixedWon) {
    result.baseWon = integer(input.baseWon, 1);
    if (!result.baseWon) return pending('조례상 공채 과세표준 확인 필요');
  }
  if (!['floor5000', 'floor10000', 'nearest5000_min5000'].includes(rule.face_rounding)) return pending('지역 조례의 절사 기준 확인 필요');
  result.faceWon = faceAmount(terms, result.baseWon, rule.face_rounding);
  if (!Number.isSafeInteger(result.faceWon)) { result.faceWon = null; return pending('지역 조례의 절사 기준 확인 필요'); }
  return { ...result, ...calculateBankCost(result.faceWon, input.bank, transferDate) };
}

export function createQuoteRegistry({ environmentalCsv, bondRules, versions = {} } = {}) {
  const errors = {};
  function build(key, parse, raw) {
    try { return raw == null ? null : parse(raw); }
    catch (error) { errors[key] = error.message; return null; }
  }
  const eco = build('eco', indexEco, environmentalCsv);
  const bond = build('bond', indexBonds, bondRules);
  return {
    available: { eco: !!eco, bond: !!bond }, errors, counts: { eco: eco?.count || 0, bond: bond?.count || 0 },
    versions: { eco: eco ? versions.eco || null : null, bond: bond ? versions.bond || null : null },
    incompleteEcoRows: eco?.incomplete || 0, regions: [...(bond?.byRegion.keys() || [])].sort(),
    matchEco: vehicle => matchEco(eco, vehicle),
    calculateBond: input => calculateBond(bond, input || {})
  };
}

async function readSource(key) {
  const hash = manifest[key];
  if (!hash) return null;
  try {
    const url = new URL('./quote-rules/' + filenames[key], import.meta.url);
    url.searchParams.set('v', hash);
    const response = await fetch(url, { cache: 'no-cache', credentials: 'omit', mode: 'same-origin' });
    if (!response.ok) return null;
    const bytes = await response.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const hex = Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('');
    return hex === hash ? new TextDecoder('utf-8', { fatal: true }).decode(bytes) : null;
  } catch {
    return null;
  }
}

let loaded;
export function loadQuoteRegistry() {
  return loaded ??= Promise.all([readSource('eco'), readSource('bond')]).then(([environmentalCsv, bondRules]) =>
    createQuoteRegistry({ environmentalCsv, bondRules, versions: manifest }));
}
