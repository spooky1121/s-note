/** Pure input model for the shared, Excel-style monthly workbook. */
export const TYPE = 'snote-monthly-workbook';
export const VERSION = 3;
export const DEFAULT_COLUMN_LABELS = Object.freeze({
  dealers: Object.freeze({ name: '성명', buyCount: '매입 대수', sellCount: '매도 대수', buyExempt: '매입비 면제', yardExempt: '마당비 면제', lightCount: '경차', buyFee: '매입비', sellFee: '매도비', yardFee: '마당비 입금', total: '총입금액', memo: '기타' }),
  revenues: Object.freeze({ description: '항목', amount: '금액', memo: '기타' }),
  expenses: Object.freeze({ label: '항목', amount: '금액', memo: '기타' })
});

const MONEY_MAX = 999999999999;
const COUNT_MAX = 999999;
const LIMITS = { dealers: 50, revenues: 200, expenses: 200, adjustments: 50, accounts: 30, finance: 30, receivables: 100, differenceItems: 50 };
const MONEY_FIELDS = { dealers: ['buyFee', 'sellFee', 'yardFee'], revenues: ['amount'], expenses: ['amount'], adjustments: ['amount'], accounts: ['balance'], finance: ['limit', 'used'], receivables: ['amount'], differenceItems: ['amount'] };
// v2.379 · Fee rules differ by company; they live in the company's monthly book and
// carry forward to the next month. 'rate' derives the fee from the dealer unit rate.
export const FEE_MODES = Object.freeze(['rate', 'manual']);
export const EXEMPT_FIELDS = Object.freeze(['buyExempt', 'yardExempt', 'lightCount']);
export function defaultRules() {
  return { buy: { mode: 'rate' }, sell: { mode: 'rate' }, yard: { mode: 'rate', monthlyCap: null, lightRate: null } };
}
const COMMON_EXPENSES = ['임차료', '관리비', '주차비', '통신비', '회비', '보험료', '급여', '금융이자', '기타운영비'];
const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value) && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);

function invalid(message, errors) {
  const error = new Error(message);
  error.code = 'INVALID_DATA';
  if (errors) error.errors = errors;
  return error;
}
function validMonth(value) {
  return typeof value === 'string' && /^(?!0000)[0-9]{4}-(0[1-9]|1[0-2])$/.test(value);
}
function requireMonth(month) {
  if (!validMonth(month)) throw invalid('월은 YYYY-MM 형식으로 입력해 주세요.');
  return month;
}
export function previousMonth(month) {
  requireMonth(month);
  const year = Number(month.slice(0, 4)), number = Number(month.slice(5));
  if (number > 1) return `${String(year).padStart(4, '0')}-${String(number - 1).padStart(2, '0')}`;
  return year > 1 ? `${String(year - 1).padStart(4, '0')}-12` : null;
}

/** Empty is unknown, while an explicitly entered zero is a real zero. */
export function parseNumber(text, { count = false, allowNegative = true } = {}) {
  if (text === null || text === undefined) return null;
  const maximum = count ? COUNT_MAX : MONEY_MAX;
  if (typeof text === 'number') {
    if (!Number.isSafeInteger(text) || Math.abs(text) > maximum || ((count || !allowNegative) && text < 0)) throw invalid(count ? '대수는 0~999999의 정수로 입력해 주세요.' : '금액은 허용 범위 안의 원 단위 정수로 입력해 주세요.');
    return text === 0 ? 0 : text;
  }
  if (typeof text !== 'string') throw invalid('숫자 입력 형식을 확인해 주세요.');
  let value = text.normalize('NFKC').trim();
  if (!value) return null;
  let accountingNegative = false;
  if (value.startsWith('(') || value.endsWith(')')) {
    if (!value.startsWith('(') || !value.endsWith(')')) throw invalid('괄호 금액 형식을 확인해 주세요.');
    accountingNegative = true;
    value = value.slice(1, -1).trim();
  }
  if (count) {
    value = value.replace(/\s*대$/, '').trim();
  } else {
    value = value.replace(/^([+-]?)\s*₩\s*/, '$1').replace(/\s*원$/, '').trim();
  }
  if (accountingNegative && /^[+-]/.test(value)) throw invalid('금액 부호를 한 번만 입력해 주세요.');
  if (!/^[+-]?(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)$/.test(value)) throw invalid('소수·지수 표기 없이 정수로 입력해 주세요.');
  let integer;
  try { integer = BigInt(value.replaceAll(',', '')); } catch { throw invalid('숫자 입력 형식을 확인해 주세요.'); }
  if (accountingNegative) integer = -integer;
  if (integer > BigInt(maximum) || integer < -BigInt(maximum) || ((count || !allowNegative) && integer < 0n)) throw invalid(count ? '대수는 0~999999의 정수로 입력해 주세요.' : '금액 범위와 음수 허용 여부를 확인해 주세요.');
  return Number(integer) || 0;
}

export function createBook(month) {
  requireMonth(month);
  return {
    type: TYPE, version: VERSION, id: `monthly-book:${month}`, month,
    dealers: Array.from({ length: 9 }, (_, index) => ({ id: `dealer-${index + 1}`, name: '', buyCount: null, sellCount: null, buyExempt: null, yardExempt: null, lightCount: null, buyFee: null, sellFee: null, yardFee: null, memo: '' })),
    revenues: Array.from({ length: 3 }, (_, index) => ({ id: `revenue-${index + 1}`, description: '', amount: null, memo: '' })),
    expenses: COMMON_EXPENSES.map((label, index) => ({ id: `expense-${index + 1}`, label, amount: null, memo: '' })),
    columnLabels: Object.fromEntries(Object.entries(DEFAULT_COLUMN_LABELS).map(([group, labels]) => [group, { ...labels }])),
    adjustments: Array.from({ length: 2 }, (_, index) => ({ id: `adjustment-${index + 1}`, label: '', amount: null })),
    opening: { mode: 'auto', amount: null },
    accounts: ['법인통장', '매입비통장', '기타계좌'].map((label, index) => ({ id: `account-${index + 1}`, label, balance: null })),
    finance: Array.from({ length: 3 }, (_, index) => ({ id: `finance-${index + 1}`, label: '', limit: null, used: null, rate: null })),
    receivables: Array.from({ length: 3 }, (_, index) => ({ id: `receivable-${index + 1}`, label: '', amount: null, note: '' })),
    differenceItems: Array.from({ length: 2 }, (_, index) => ({ id: `difference-${index + 1}`, label: '', amount: null })),
    rules: defaultRules(),
    note: ''
  };
}

export function validateBook(value) {
  const errors = [];
  const add = (path, message) => errors.push({ path, message });
  if (!plain(value)) return { ok: false, book: null, errors: [{ path: '', message: '월정산 데이터 형식을 확인해 주세요.' }] };
  if (value.type !== TYPE) add('type', '월정산 데이터 종류가 올바르지 않습니다.');
  if (![1, 2, VERSION].includes(value.version)) add('version', '지원하지 않는 월정산 데이터 버전입니다.');
  const legacy = value.version === 1;
  if (!validMonth(value.month)) add('month', '월은 YYYY-MM 형식이어야 합니다.');
  if (value.id !== `monthly-book:${value.month}`) add('id', '월정산 식별자와 월이 일치하지 않습니다.');
  const string = (object, key, path, maximum, nonempty = false) => {
    const raw = object[key];
    if (typeof raw !== 'string') { add(path, '문자열 입력 형식을 확인해 주세요.'); return ''; }
    const result = raw.trim();
    if (result.length > maximum || (nonempty && !result)) add(path, `입력 길이를 확인해 주세요. (최대 ${maximum}자)`);
    return result;
  };
  const money = (object, key, path, nonnegative = false, count = false) => {
    const number = object[key];
    if (number === null) return null;
    if (typeof number !== 'number' || !Number.isSafeInteger(number) || Math.abs(number) > (count ? COUNT_MAX : MONEY_MAX) || ((nonnegative || count) && number < 0)) {
      add(path, count ? '대수는 0~999999의 정수 또는 미입력이어야 합니다.' : '금액은 허용 범위의 원 단위 정수 또는 미입력이어야 합니다.');
      return null;
    }
    return number === 0 ? 0 : number;
  };
  const book = { type: TYPE, version: VERSION, id: value.id, month: value.month };
  for (const [section, maximum] of Object.entries(LIMITS)) {
    // Reading a v1 workbook supplies only empty new fields; loading never writes an upgrade.
    if (legacy && section === 'revenues' && !own(value, section)) { book.revenues = []; continue; }
    // v1/v2 books have no difference reasons yet; reading them never writes an upgrade.
    if (section === 'differenceItems' && !own(value, section)) { book.differenceItems = []; continue; }
    if (!Array.isArray(value[section])) { add(section, '행 목록 형식이 올바르지 않습니다.'); book[section] = []; continue; }
    if (value[section].length > maximum) add(section, `최대 ${maximum}행까지 입력할 수 있습니다.`);
    const ids = new Set();
    book[section] = value[section].map((row, index) => {
      const path = `${section}[${index}]`;
      if (!plain(row)) { add(path, '행 데이터 형식이 올바르지 않습니다.'); return {}; }
      const item = { id: string(row, 'id', `${path}.id`, 100, true) };
      if (ids.has(item.id)) add(`${path}.id`, '같은 표에서 행 식별자가 중복되었습니다.');
      ids.add(item.id);
      if (section === 'dealers') {
        item.name = string(row, 'name', `${path}.name`, 60);
        item.buyCount = money(row, 'buyCount', `${path}.buyCount`, true, true);
        item.sellCount = money(row, 'sellCount', `${path}.sellCount`, true, true);
        for (const key of EXEMPT_FIELDS) item[key] = own(row, key) ? money(row, key, `${path}.${key}`, true, true) : null;
      } else if (section === 'revenues') item.description = string(row, 'description', `${path}.description`, 120);
      else item.label = string(row, 'label', `${path}.label`, 120);
      for (const key of MONEY_FIELDS[section]) item[key] = money(row, key, `${path}.${key}`, section === 'finance');
      if (section === 'finance') {
        const rate = row.rate;
        if (rate !== null && (typeof rate !== 'number' || !Number.isFinite(rate) || rate < 0 || rate > 100)) add(`${path}.rate`, '참고 비율은 0~100 또는 미입력이어야 합니다.');
        item.rate = rate;
      }
      if (section === 'receivables') item.note = string(row, 'note', `${path}.note`, 500);
      if (['dealers', 'revenues', 'expenses'].includes(section)) item.memo = legacy && !own(row, 'memo') ? '' : string(row, 'memo', `${path}.memo`, 500);
      return item;
    });
  }
  book.columnLabels = {};
  const suppliedLabels = legacy && !own(value, 'columnLabels') ? DEFAULT_COLUMN_LABELS : value.columnLabels;
  if (!plain(suppliedLabels)) add('columnLabels', '열 이름 설정 형식을 확인해 주세요.');
  else if (Object.keys(suppliedLabels).some(group => !own(DEFAULT_COLUMN_LABELS, group))) add('columnLabels', '지원하지 않는 표의 열 이름입니다.');
  for (const [group, defaults] of Object.entries(DEFAULT_COLUMN_LABELS)) {
    book.columnLabels[group] = {};
    const labels = plain(suppliedLabels) && suppliedLabels[group];
    if (!plain(labels)) { add(`columnLabels.${group}`, '표의 열 이름 설정을 확인해 주세요.'); continue; }
    if (Object.keys(labels).some(key => !own(defaults, key))) add(`columnLabels.${group}`, '지원하지 않는 열 이름입니다.');
    for (const key of Object.keys(defaults)) {
      const path = `columnLabels.${group}.${key}`, raw = labels[key];
      // Labels added in a later version fall back to their default name.
      if (raw === undefined && EXEMPT_FIELDS.includes(key)) { book.columnLabels[group][key] = defaults[key]; continue; }
      if (typeof raw !== 'string') { add(path, '열 이름은 문자열로 입력해 주세요.'); continue; }
      const label = raw.normalize('NFC').trim();
      if (!label || label.length > 40 || /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(raw)) add(path, '열 이름은 줄바꿈 없이 1~40자로 입력해 주세요.');
      book.columnLabels[group][key] = label;
    }
  }
  if (!plain(value.opening)) { add('opening', '이월 설정 형식이 올바르지 않습니다.'); book.opening = { mode: 'auto', amount: null }; }
  else {
    if (!['auto', 'manual'].includes(value.opening.mode)) add('opening.mode', '이월 방식이 올바르지 않습니다.');
    book.opening = { mode: value.opening.mode, amount: money(value.opening, 'amount', 'opening.amount') };
  }
  book.rules = defaultRules();
  if (own(value, 'rules')) {
    const rules = value.rules;
    if (!plain(rules) || Object.keys(rules).some(key => !['buy', 'sell', 'yard'].includes(key))) add('rules', '정산 규칙 형식을 확인해 주세요.');
    else for (const key of ['buy', 'sell', 'yard']) {
      const rule = rules[key];
      if (rule === undefined) continue;
      const allowed = key === 'yard' ? ['mode', 'monthlyCap', 'lightRate'] : ['mode'];
      if (!plain(rule) || Object.keys(rule).some(field => !allowed.includes(field))) { add(`rules.${key}`, '정산 규칙 형식을 확인해 주세요.'); continue; }
      if (own(rule, 'mode')) { if (FEE_MODES.includes(rule.mode)) book.rules[key].mode = rule.mode; else add(`rules.${key}.mode`, '금액 계산 방식을 확인해 주세요.'); }
      if (key === 'yard') {
        if (own(rule, 'monthlyCap')) book.rules.yard.monthlyCap = money(rule, 'monthlyCap', 'rules.yard.monthlyCap', true, true);
        if (own(rule, 'lightRate')) book.rules.yard.lightRate = money(rule, 'lightRate', 'rules.yard.lightRate', true);
      }
    }
  }
  book.note = string(value, 'note', 'note', 500);
  for (const key of ['updatedAt', 'writeId']) if (own(value, key)) book[key] = string(value, key, key, 100);
  return { ok: errors.length === 0, book: errors.length ? null : book, errors };
}

export function normalizeBook(value) {
  const result = validateBook(value);
  if (!result.ok) throw invalid(result.errors[0]?.message || '월정산 데이터가 올바르지 않습니다.', result.errors);
  return result.book;
}
function requirePayload(payload) {
  if (!Array.isArray(payload)) throw invalid('기존 월정산 원장이 배열 형식이 아닙니다.');
  return payload;
}
export function listBooks(payload) {
  requirePayload(payload);
  const months = new Set(), result = [];
  for (const record of payload) {
    if (!plain(record) || record.type !== TYPE) continue;
    const book = normalizeBook(record);
    if (months.has(book.month)) throw invalid('같은 월의 월정산표가 중복되어 있습니다. 서버 자료를 확인해 주세요.');
    months.add(book.month); result.push(book);
  }
  return result.sort((left, right) => left.month.localeCompare(right.month));
}
export function legacyRows(payload) {
  requirePayload(payload);
  return payload.filter(record => !plain(record) || record.type !== TYPE);
}
export function mergeMonth(payload, value) {
  listBooks(payload); // Validate all reserved records and duplicates before any merge.
  const book = normalizeBook(value);
  let replaced = false;
  const result = payload.map(record => {
    if (plain(record) && record.type === TYPE && record.month === book.month) {
      replaced = true; return book;
    }
    return record;
  });
  if (!replaced) result.push(book);
  return result;
}

function safe(number) {
  if (!Number.isSafeInteger(number)) throw invalid('합계 또는 이월 금액이 안전한 정수 범위를 넘었습니다.');
  return number === 0 ? 0 : number;
}
const sum = numbers => numbers.reduce((total, number) => safe(total + (number === null ? 0 : number)), 0);
/** Read-only parent aggregate. Never merges current finance into a saved monthly record. */
export function normalizeInventoryFinance(value, companyId) {
  if (!plain(value) || typeof value.ready !== 'boolean' || typeof value.companyId !== 'string'
      || !value.companyId || (companyId !== undefined && value.companyId !== companyId)
      || typeof value.key !== 'string' || value.key.length > 2000) return null;
  if (!value.ready) return { key: value.key, companyId: value.companyId, ready: false };
  if (!value.key || !Number.isSafeInteger(value.limit) || value.limit < 0
      || !Number.isSafeInteger(value.used) || value.used < 0
      || !Number.isSafeInteger(value.remaining) || value.remaining !== value.limit - value.used) return null;
  return { key: value.key, companyId: value.companyId, ready: true, limit: value.limit, used: value.used, remaining: value.remaining };
}
// v2.370 (user decision): sales are counted per registered account. A typed row
// whose name equals a row linked to a registered account ("dealer-member:<uuid>")
// is kept and shown, but it is excluded from every total so the same sale is
// never counted twice. Renaming the typed row brings it back into the totals.
const LINKED_DEALER = /^dealer-member:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const dealerName = value => String(value ?? '').trim().normalize('NFC');
export function shadowedDealerIds(book) {
  const linked = new Set((book?.dealers || []).filter(row => LINKED_DEALER.test(row.id) && dealerName(row.name)).map(row => dealerName(row.name)));
  return new Set((book?.dealers || []).filter(row => !LINKED_DEALER.test(row.id) && dealerName(row.name) && linked.has(dealerName(row.name))).map(row => row.id));
}
export function countedDealers(book) {
  const shadowed = shadowedDealerIds(book);
  return book.dealers.filter(row => !shadowed.has(row.id));
}
const nonnegative = value => (value === null ? 0 : Math.max(0, value));
/** Charged counts for one dealer row under the company rules. Pure and total-free. */
export function dealerCharges(row, rules = defaultRules()) {
  const buyCharged = nonnegative(nonnegative(row?.buyCount) - nonnegative(row?.buyExempt));
  const yardBase = nonnegative(nonnegative(row?.sellCount) - nonnegative(row?.yardExempt));
  const cap = rules?.yard?.monthlyCap;
  const yardCharged = cap === null || cap === undefined ? yardBase : Math.min(cap, yardBase);
  const lightCharged = Math.min(nonnegative(row?.lightCount), yardCharged);
  return { buyCharged, sellCharged: nonnegative(row?.sellCount), yardBase, yardCharged, capExempt: yardBase - yardCharged, lightCharged };
}
/** Fee amounts from unit rates; null where the rule is manual or the rate is unknown. */
export function dealerFees(row, unit, rules = defaultRules()) {
  const charges = dealerCharges(row, rules), result = { buyFee: null, sellFee: null, yardFee: null };
  const rate = key => (unit && Number.isSafeInteger(unit[key]) && unit[key] >= 0 ? unit[key] : null);
  if (rules.buy.mode === 'rate' && rate('buyRate') !== null && row.buyCount !== null) result.buyFee = safe(rate('buyRate') * charges.buyCharged);
  if (rules.sell.mode === 'rate' && rate('sellRate') !== null && row.sellCount !== null) result.sellFee = safe(rate('sellRate') * charges.sellCharged);
  if (rules.yard.mode === 'rate' && rate('yardRate') !== null && row.sellCount !== null) {
    const light = rules.yard.lightRate === null ? rate('yardRate') : rules.yard.lightRate;
    result.yardFee = safe(rate('yardRate') * (charges.yardCharged - charges.lightCharged) + light * charges.lightCharged);
  }
  return result;
}
function cashTotals(book) {
  const dealers = countedDealers(book);
  const charged = dealers.map(row => dealerCharges(row, book.rules));
  const chargedTotals = { buyChargedCount: sum(charged.map(row => row.buyCharged)), yardChargedCount: sum(charged.map(row => row.yardCharged)), yardCapExempt: sum(charged.map(row => row.capExempt)), lightChargedCount: sum(charged.map(row => row.lightCharged)),
    buyExemptCount: sum(dealers.map(row => row.buyExempt)), yardExemptCount: sum(dealers.map(row => row.yardExempt)), lightCount: sum(dealers.map(row => row.lightCount)) };
  const buyCount = sum(dealers.map(row => row.buyCount)), sellCount = sum(dealers.map(row => row.sellCount));
  const buyFee = sum(dealers.map(row => row.buyFee)), sellFee = sum(dealers.map(row => row.sellFee)), yardFee = sum(dealers.map(row => row.yardFee));
  const dealerIncome = sum([buyFee, sellFee, yardFee]), revenueIncome = sum(book.revenues.map(row => row.amount));
  const income = sum([dealerIncome, revenueIncome]), expense = sum(book.expenses.map(row => row.amount));
  const operatingNet = safe(income - expense), adjustment = sum(book.adjustments.map(row => row.amount));
  return { buyCount, sellCount, ...chargedTotals, buyFee, sellFee, yardFee, dealerIncome, revenueIncome, income, expense, operatingNet, adjustment, cashNet: sum([operatingNet, adjustment]) };
}
export function calculate(value, allBooks = [], options = {}) {
  const book = normalizeBook(value);
  const books = new Map(listBooks(allBooks).map(item => [item.month, item]));
  books.set(book.month, book);
  // Iterative unwind avoids call-stack growth across long, automatically carried chains.
  const chain = [], positions = new Map();
  let current = book, result;
  for (;;) {
    const base = cashTotals(current);
    if (current.opening.mode === 'manual') {
      const known = current.opening.amount !== null;
      result = { ...base, opening: current.opening.amount, openingKnown: known, openingSource: 'manual', closing: known ? sum([current.opening.amount, base.cashNet]) : null, closingKnown: known };
      break;
    }
    const prior = previousMonth(current.month), priorBook = prior && books.get(prior);
    if (!priorBook) {
      result = { ...base, opening: null, openingKnown: false, openingSource: 'missing', closing: null, closingKnown: false };
      break;
    }
    if (positions.has(current.month)) throw invalid('이월 연결이 올바르지 않습니다.');
    positions.set(current.month, true); chain.push({ base }); current = priorBook;
  }
  while (chain.length) {
    const { base } = chain.pop();
    result = { ...base, opening: result.closing, openingKnown: result.closingKnown, openingSource: 'auto', closing: result.closingKnown ? sum([result.closing, base.cashNet]) : null, closingKnown: result.closingKnown };
  }
  const enteredBalances = book.accounts.map(row => row.balance).filter(number => number !== null);
  const bankKnown = enteredBalances.length > 0, bankActual = bankKnown ? sum(enteredBalances) : null;
  const activeFinance = book.finance.filter(row => row.limit !== null || row.used !== null);
  const limits = book.finance.map(row => row.limit).filter(number => number !== null);
  const uses = book.finance.map(row => row.used).filter(number => number !== null);
  let financeKnown = activeFinance.length > 0 && activeFinance.every(row => row.limit !== null && row.used !== null);
  let financeLimit = limits.length ? sum(limits) : null, financeUsed = uses.length ? sum(uses) : null;
  if (own(options, 'inventoryFinance')) {
    const current = normalizeInventoryFinance(options.inventoryFinance);
    financeKnown = current?.ready === true;
    financeLimit = financeKnown ? current.limit : null;
    financeUsed = financeKnown ? current.used : null;
  }
  const bankDifference = bankKnown && result.closingKnown ? safe(bankActual - result.closing) : null;
  const explained = book.differenceItems.map(row => row.amount).filter(number => number !== null);
  const differenceExplained = explained.length ? sum(explained) : null;
  return { ...result, bankActual, bankKnown, bankDifference, differenceExplained,
    differenceRemaining: bankDifference === null ? null : safe(bankDifference - (differenceExplained ?? 0)),
    receivableTotal: sum(book.receivables.map(row => row.amount)), financeLimit, financeUsed,
    financeRemaining: financeKnown ? safe(financeLimit - financeUsed) : null, financeKnown };
}

function stableJSON(value, ancestors = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value);
  if (typeof value === 'number' && Number.isFinite(value)) return JSON.stringify(value);
  if (typeof value !== 'object' || (!Array.isArray(value) && !plain(value)) || ancestors.has(value)) throw invalid('지문을 만들 수 없는 JSON 데이터입니다.');
  ancestors.add(value);
  let encoded;
  if (Array.isArray(value)) encoded = `[${Array.from(value, item => stableJSON(item, ancestors)).join(',')}]`;
  else encoded = `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableJSON(value[key], ancestors)}`).join(',')}}`;
  ancestors.delete(value);
  return encoded;
}
export async function fingerprint(record) {
  if (record === null) return null;
  const bytes = new TextEncoder().encode(stableJSON(record));
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

function csvCell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return String(value);
  let text = String(value);
  if (/^[\t\r\n]/.test(text) || /^[\s\uFEFF]*[=+\-@]/.test(text)) text = "'" + text;
  return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
}
export function exportCSV(value, allBooks = [], options = {}) {
  const book = normalizeBook(value), total = calculate(book, allBooks, options), liveFinance = own(options, 'inventoryFinance');
  const rows = [[`월정산 ${book.month}`], ['통화', '원'], [], ['요약', '값'],
    ['매입 대수', total.buyCount], ['매도 대수', total.sellCount], ['매입비 부과 대수', total.buyChargedCount], ['마당비 부과 대수', total.yardChargedCount], ['마당비 상한 초과 면제', total.yardCapExempt], ['경차(부과분)', total.lightChargedCount], ['매입비 상사수입', total.buyFee], ['매도비 상사수입', total.sellFee], ['마당비 수입', total.yardFee],
    ['딜러별 입금 합계', total.dealerIncome], ['추가 운영수익', total.revenueIncome],
    ['수입 합계', total.income], ['지출 합계', total.expense], ['운영손익', total.operatingNet], ['현금조정', total.adjustment], ['월 현금증감', total.cashNet],
    ['기초잔액', total.opening], ['이월 방식', total.openingSource === 'manual' ? '수동' : total.openingSource === 'auto' ? '전월 자동' : '전월 미설정'],
    ['마감잔액', total.closing], ['입력 계좌잔액 합계', total.bankActual], ['통장-결산 차액', total.bankDifference], ['차액 사유 합계', total.differenceExplained], ['설명되지 않은 차액', total.differenceRemaining], ['미수/정산 보조 합계', total.receivableTotal],
    ['금융 약정한도', total.financeLimit], ['금융 사용액', total.financeUsed], ['금융 잔여한도', total.financeRemaining], [],
    ['딜러별 입금'], Object.values(book.columnLabels.dealers)];
  const shadowed = shadowedDealerIds(book);
  for (const row of book.dealers) rows.push([row.name, row.buyCount, row.sellCount, row.buyExempt, row.yardExempt, row.lightCount, row.buyFee, row.sellFee, row.yardFee, sum([row.buyFee, row.sellFee, row.yardFee]), shadowed.has(row.id) ? ('[합계 제외: 등록 계정과 같은 이름] ' + row.memo).trim() : row.memo]);
  rows.push([], ['운영수익 · 딜러별 입금 외 추가 수입'], Object.values(book.columnLabels.revenues));
  for (const row of book.revenues) rows.push([row.description, row.amount, row.memo]);
  rows.push([], ['운영지출'], Object.values(book.columnLabels.expenses));
  for (const row of book.expenses) rows.push([row.label, row.amount, row.memo]);
  rows.push([], ['현금 조정'], ['항목', '부호 있는 금액']);
  for (const row of book.adjustments) rows.push([row.label, row.amount]);
  rows.push([], ['계좌 잔액'], ['계좌명', '잔액']);
  for (const row of book.accounts) rows.push([row.label, row.balance]);
  rows.push([], ['통장 차액 사유'], ['항목', '금액']);
  for (const row of book.differenceItems) rows.push([row.label, row.amount]);
  if (liveFinance) {
    rows.push([], ['재고금융 · 현재 등록 기준'], ['항목', '전체 한도', '현재 사용', '잔여 한도'],
      ['현재 등록 금융사 합계', total.financeLimit, total.financeUsed, total.financeRemaining]);
  } else {
    rows.push([], ['재고금융'], ['항목', '약정한도', '사용액', '잔여한도', '참고 비율(%)']);
    for (const row of book.finance) rows.push([row.label, row.limit, row.used, row.limit !== null && row.used !== null ? safe(row.limit - row.used) : null, row.rate]);
  }
  rows.push([], ['미수/정산 보조'], ['항목', '금액', '메모']);
  for (const row of book.receivables) rows.push([row.label, row.amount, row.note]);
  rows.push([], ['월 메모'], [book.note]);
  return '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
