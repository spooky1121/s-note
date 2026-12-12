/** Exact-month unit fee provider. Does not change vehicles or workbook JSON. */
export const MAX_DEALER_RATE = 999999999999;
export const MAX_DEALER_RATE_MEMBERS = 2000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MONTH = /^(?!0000)[0-9]{4}-(0[1-9]|1[0-2])$/;
const FIELDS = ['buyRate', 'sellRate', 'yardRate'];
const MESSAGES = {
  INVALID_DATA: '딜러별 단가 입력 형식을 확인해 주세요.',
  FORBIDDEN: '딜러별 단가를 이용할 권한이 없습니다.',
  CONTEXT_CHANGED: '로그인 또는 회사 연결이 변경되었습니다. 현재 화면을 다시 열어 주세요.',
  CONFLICT: '같은 월의 단가가 다른 화면에서 변경되었습니다. 서버 단가를 확인해 주세요.',
  NETWORK: '단가 저장 결과를 확인하지 못했습니다. 입력 내용을 유지하고 다시 시도해 주세요.'
};
function failure(code, details = {}) { return Object.assign(new Error(MESSAGES[code]), { code }, details); }
function object(value) { return value !== null && typeof value === 'object' && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value)); }
function validVersion(value) { return Number.isInteger(value) && value >= 0 && value <= 2147483647; }
function validMonth(value) { return typeof value === 'string' && MONTH.test(value); }
function contextValid(value) { return object(value) && typeof value.companyId === 'string' && UUID.test(value.companyId) && typeof value.userId === 'string' && UUID.test(value.userId); }

export function normalizeDealerRates(rates) {
  if (!object(rates) || Object.keys(rates).length > MAX_DEALER_RATE_MEMBERS) throw failure('INVALID_DATA');
  const clean = {};
  for (const memberId of Object.keys(rates).sort()) {
    const entry = rates[memberId];
    if (!UUID.test(memberId) || !object(entry) || Object.keys(entry).length !== FIELDS.length || FIELDS.some(key => !Object.hasOwn(entry, key))) throw failure('INVALID_DATA');
    const row = {};
    for (const key of FIELDS) {
      const value = entry[key];
      if (value !== null && (!Number.isSafeInteger(value) || value < 0 || value > MAX_DEALER_RATE)) throw failure('INVALID_DATA');
      row[key] = value;
    }
    clean[memberId] = row;
  }
  return clean;
}

export function normalizeDealerRateSnapshot(snapshot, expected) {
  if (!object(snapshot) || !contextValid(snapshot) || !validMonth(snapshot.month) || !validVersion(snapshot.version)) throw failure('INVALID_DATA');
  if (!contextValid(expected) || !validMonth(expected.month)) throw failure('INVALID_DATA');
  if (snapshot.companyId !== expected.companyId || snapshot.userId !== expected.userId || snapshot.month !== expected.month) throw failure('CONTEXT_CHANGED');
  return { companyId: snapshot.companyId, userId: snapshot.userId, month: snapshot.month, version: snapshot.version, rates: normalizeDealerRates(snapshot.rates) };
}

function externalError(error) {
  if (Object.hasOwn(MESSAGES, error?.code)) return failure(error.code);
  const message = String(error?.message || '');
  if (/MONTHLY_RATES_CONTEXT_CHANGED/.test(message)) return failure('CONTEXT_CHANGED');
  if (error?.code === '40001' || /MONTHLY_RATES_CONFLICT/.test(message)) return failure('CONFLICT');
  if (error?.code === '42501' || /FORBIDDEN|MONTHLY_RATES_MEMBER_UNAVAILABLE/.test(message)) return failure('FORBIDDEN');
  if (['22023', '22P02', '22003'].includes(error?.code) || /MONTHLY_RATES_INVALID_DATA/.test(message)) return failure('INVALID_DATA');
  return failure('NETWORK');
}
function equal(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

export function createDealerRateStore(client, context, isCurrent) {
  if (!client || typeof client.rpc !== 'function' || !contextValid(context) || typeof isCurrent !== 'function') throw failure('INVALID_DATA');
  const captured = { companyId: context.companyId, userId: context.userId };
  let tail = Promise.resolve();
  function check() {
    let current = false;
    try { current = isCurrent(captured) === true && context.companyId === captured.companyId && context.userId === captured.userId; } catch {}
    if (!current) throw failure('CONTEXT_CHANGED');
  }
  async function rpc(name, month, extra = {}) {
    check();
    let result;
    try { result = await client.rpc(name, { p_expected_company_id: captured.companyId, p_expected_user_id: captured.userId, p_month: month, ...extra }); }
    catch (error) { check(); throw externalError(error); }
    check();
    if (result?.error) throw externalError(result.error);
    return normalizeDealerRateSnapshot(result?.data, { ...captured, month });
  }
  async function load(month) {
    check();
    if (!validMonth(month)) throw failure('INVALID_DATA');
    return rpc('snote_monthly_dealer_rates_load', month);
  }
  async function saveRequest(month, rates, expectedVersion) {
    try {
      const snapshot = await rpc('snote_monthly_dealer_rates_save', month, { p_rates: rates, p_expected_version: expectedVersion });
      if ((snapshot.version === expectedVersion || snapshot.version === expectedVersion + 1) && equal(snapshot.rates, rates)) return snapshot;
      throw failure('NETWORK');
    } catch (error) {
      check();
      if (!['NETWORK', 'CONFLICT', 'INVALID_DATA'].includes(error?.code)) throw error;
      // A lost/malformed acknowledgement can follow a committed transaction.
      // Read only this month and never retry against a newer version blindly.
      let remote;
      try { remote = await load(month); }
      catch (readError) { check(); throw readError.code === 'CONTEXT_CHANGED' || readError.code === 'FORBIDDEN' ? readError : failure('NETWORK'); }
      if ((remote.version === expectedVersion || remote.version === expectedVersion + 1) && equal(remote.rates, rates)) return remote;
      if (remote.version !== expectedVersion || error.code === 'CONFLICT') throw failure('CONFLICT', { snapshot: remote });
      throw failure(error.code === 'INVALID_DATA' ? 'INVALID_DATA' : 'NETWORK');
    }
  }
  return {
    load,
    save(month, input, expectedVersion) {
      let rates;
      try { check(); if (!validMonth(month) || !validVersion(expectedVersion)) throw failure('INVALID_DATA'); rates = normalizeDealerRates(input); }
      catch (error) { return Promise.reject(error); }
      const pending = tail.then(() => { check(); return saveRequest(month, rates, expectedVersion); });
      tail = pending.catch(() => {});
      return pending;
    }
  };
}
