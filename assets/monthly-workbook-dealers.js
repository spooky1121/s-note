/** Company-scoped dealer counts and a read-only purchase tax summary. */
import './money.js?v=2.76';
import { normalizeBook } from './monthly-workbook-model.js?v=2.379';

const NIL = '00000000-0000-0000-0000-000000000000';
const PREFIX = 'dealer-member:';
const MAX_VEHICLE_COST_WON = 1_000_000_000_000;
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value) && value !== NIL;
const monthOK = value => typeof value === 'string' && /^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(value);
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const count = value => Number.isSafeInteger(value) && value >= 0 && value <= 999999;
const cleanName = value => value.trim().normalize('NFC').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 60);
const sameName = value => String(value || '').trim().normalize('NFC');
function invalid() { throw Object.assign(new Error('딜러 이름과 월별 대수의 조회 범위를 확인하지 못했습니다.'), { code: 'INVALID_DEALER_ACTIVITY' }); }
function dateMonth(value) {
  if (typeof value !== 'string') return '';
  const match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(value.trim());
  if (!match || match[1] === '0000') return '';
  const day = match[1] + '-' + match[2].padStart(2, '0') + '-' + match[3].padStart(2, '0');
  const time = Date.parse(day + 'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === day ? day.slice(0, 7) : '';
}
export function dealerMemberId(id) {
  const memberId = typeof id === 'string' && id.startsWith(PREFIX) ? id.slice(PREFIX.length) : '';
  return uuid(memberId) ? memberId : null;
}

// The company RPC returns the stored wire format, before the editor fills blank costs.
function savedAcquisitionTax(car) {
  if (!record(car.costs)) return null;
  const raw = car.costs.acquisitionTax;
  if (typeof raw !== 'number' && typeof raw !== 'string') return null;
  const text = String(raw).trim(), krw = car.moneyUnit === 'KRW';
  if (!krw && Object.hasOwn(car, 'moneyUnit')) return null;
  if (text.length > 40 || !(krw ? /^\d+(?:\.0+)?$/ : /^\d+(?:\.\d{1,4}0*)?$/).test(text)) return null;
  const amount = krw ? Number(text) : globalThis.SnoteMoney.toWon(text);
  return Number.isSafeInteger(amount) && amount >= 0 && amount <= MAX_VEHICLE_COST_WON ? amount : null;
}

function normalizeTaxSummary(value) {
  if (!record(value)) return null;
  const { amountWon, confirmedCount, estimatedCount = 0, missingAmounts, missingPurchaseDates } = value;
  if (!count(estimatedCount) || estimatedCount > confirmedCount) return null;
  if (![confirmedCount, missingAmounts, missingPurchaseDates].every(count)) return null;
  if (amountWon !== null && (!Number.isSafeInteger(amountWon) || amountWon < 0 || amountWon > confirmedCount * MAX_VEHICLE_COST_WON)) return null;
  if (!confirmedCount && (missingAmounts || missingPurchaseDates) && amountWon !== null) return null;
  return { amountWon, confirmedCount, missingAmounts, missingPurchaseDates, ...(estimatedCount ? { estimatedCount } : {}) };
}

/** Only call with a complete company RPC and an exact-count active member read. */
export function buildDealerActivity({ companyId, month, key, members, datasets, owners }) {
  if (!uuid(companyId) || !monthOK(month) || typeof key !== 'string' || !key || key.length > 2000
      || !Array.isArray(members) || members.length > 50 || !Array.isArray(datasets) || datasets.length > 2000 || !Array.isArray(owners)) invalid();
  const dealers = [], byId = new Map(), datasetKeys = new Set(), sourceOwners = new Set();
  const acquisitionTax = { amountWon: 0, confirmedCount: 0, missingAmounts: 0, missingPurchaseDates: 0 };
  for (const member of members) {
    if (!record(member) || !uuid(member.user_id) || member.company_id !== companyId || member.active !== true
        || !['dealer', 'admin'].includes(member.role) || typeof member.display_name !== 'string' || member.display_name.length > 120 || byId.has(member.user_id)) invalid();
    const dealer = { memberId: member.user_id, name: cleanName(member.display_name) || '이름 미등록', buyCount: 0, sellCount: 0, missingPurchaseDates: 0, missingSoldDates: 0 };
    dealers.push(dealer); byId.set(member.user_id, dealer);
  }
  for (const dataset of datasets) {
    if (!record(dataset) || !uuid(dataset.ownerId) || !['cars', 'covers'].includes(dataset.dataset)
        || !Number.isSafeInteger(dataset.revision) || dataset.revision < 0
        || dataset.dataset === 'cars' && !Array.isArray(dataset.payload)
        || dataset.dataset === 'covers' && !record(dataset.payload)) invalid();
    const sourceKey = dataset.dataset + ':' + dataset.ownerId;
    if (datasetKeys.has(sourceKey)) invalid();
    datasetKeys.add(sourceKey); sourceOwners.add(dataset.ownerId);
    if (dataset.dataset !== 'cars') continue;
    const ids = new Set(), dealer = byId.get(dataset.ownerId);
    for (const car of dataset.payload) {
      if (!record(car) || !['string', 'number'].includes(typeof car.id) || !String(car.id).trim() || String(car.id).length > 200
          || typeof car.id === 'number' && !Number.isSafeInteger(car.id) || ids.has(String(car.id)) || typeof car.status !== 'string') invalid();
      ids.add(String(car.id));
      const bought = dateMonth(car.purchaseAt);
      // All company purchases count once, even after sale or owner deactivation.
      if (!bought) acquisitionTax.missingPurchaseDates++;
      else if (bought === month) {
        const amount = savedAcquisitionTax(car);
        if (amount === null) acquisitionTax.missingAmounts++;
        else {
          acquisitionTax.confirmedCount++;
          acquisitionTax.amountWon += amount;
          if (car.inventoryAcquisitionTax?.mode === 'auto') acquisitionTax.estimatedCount = (acquisitionTax.estimatedCount || 0) + 1;
        }
      }
      if (!dealer) continue; // Former/inactive owners retain their existing workbook rows.
      if (!bought) dealer.missingPurchaseDates++;
      else if (bought === month) dealer.buyCount++;
      if (car.status === '판매완료') {
        const sold = dateMonth(car.soldAt);
        if (!sold) dealer.missingSoldDates++;
        else if (sold === month) dealer.sellCount++;
      }
    }
  }
  const seenOwners = new Set();
  for (const owner of owners) {
    if (!record(owner) || !uuid(owner.id) || !sourceOwners.has(owner.id) || seenOwners.has(owner.id)) invalid();
    seenOwners.add(owner.id);
  }
  if ([...sourceOwners].some(id => !seenOwners.has(id))) invalid();
  for (const dealer of dealers) {
    if (![dealer.buyCount, dealer.sellCount, dealer.missingPurchaseDates, dealer.missingSoldDates].every(count)) invalid();
    if (dealer.missingPurchaseDates) dealer.buyCount = null;
    if (dealer.missingSoldDates) dealer.sellCount = null;
  }
  if (!Number.isSafeInteger(acquisitionTax.amountWon)
      || !acquisitionTax.confirmedCount && (acquisitionTax.missingAmounts || acquisitionTax.missingPurchaseDates)) acquisitionTax.amountWon = null;
  return { companyId, month, key, ready: true, dealers, acquisitionTax };
}

export function normalizeDealerActivity(value, { companyId, month } = {}) {
  if (!record(value) || typeof value.companyId !== 'string' || !value.companyId || companyId !== undefined && value.companyId !== companyId
      || !monthOK(value.month) || month !== undefined && value.month !== month || typeof value.key !== 'string' || !value.key || value.key.length > 2000 || typeof value.ready !== 'boolean') return null;
  if (!value.ready) return { companyId: value.companyId, month: value.month, key: value.key, ready: false,
    state: ['loading', 'unavailable'].includes(value.state) ? value.state : 'unavailable', message: typeof value.message === 'string' ? value.message.slice(0, 300) : '' };
  if (!Array.isArray(value.dealers) || value.dealers.length > 50) return null;
  const seen = new Set(), dealers = [];
  for (const dealer of value.dealers) {
    if (!record(dealer) || !uuid(dealer.memberId) || seen.has(dealer.memberId) || typeof dealer.name !== 'string'
        || !dealer.name.trim() || dealer.name.length > 60 || /[\u0000-\u001f\u007f]/.test(dealer.name)
        || !count(dealer.missingPurchaseDates) || !count(dealer.missingSoldDates)
        || (dealer.missingPurchaseDates ? dealer.buyCount !== null : !count(dealer.buyCount))
        || (dealer.missingSoldDates ? dealer.sellCount !== null : !count(dealer.sellCount))) return null;
    seen.add(dealer.memberId); dealers.push({ memberId: dealer.memberId, name: sameName(dealer.name), buyCount: dealer.buyCount, sellCount: dealer.sellCount,
      missingPurchaseDates: dealer.missingPurchaseDates, missingSoldDates: dealer.missingSoldDates });
  }
  return { companyId: value.companyId, month: value.month, key: value.key, ready: true, dealers,
    acquisitionTax: normalizeTaxSummary(value.acquisitionTax) };
}

/** Links only unambiguous names; fees, memo, inactive rows and unrelated sections survive. */
export function mergeDealerActivity(value, activity, { companyId } = {}) {
  const book = normalizeBook(value), snapshot = normalizeDealerActivity(activity, { companyId, month: book.month });
  const unchanged = (status, extra = {}) => ({ book, changed: false, applied: false, status, unconfirmed: [], ambiguousNames: [], ambiguousMembers: [], origins: {}, ...extra });
  if (!snapshot) return unchanged('invalid');
  if (!snapshot.ready) return unchanged(snapshot.state || 'unavailable');
  const before = JSON.stringify(book), names = new Map(), rows = book.dealers.map(row => ({ ...row })), unconfirmed = [];
  const originalIds = new Map(rows.map(row => [row, row.id]));
  for (const dealer of snapshot.dealers) names.set(dealer.name, (names.get(dealer.name) || 0) + 1);
  const blank = row => !row.name && ['buyCount', 'sellCount', 'buyExempt', 'yardExempt', 'lightCount', 'buyFee', 'sellFee', 'yardFee'].every(field => row[field] === null || row[field] === undefined) && !row.memo && !dealerMemberId(row.id);
  const manualSameName = name => rows.filter(item => !dealerMemberId(item.id) && sameName(item.name) === name);
  for (const dealer of snapshot.dealers) {
    const stableId = PREFIX + dealer.memberId;
    let row = rows.find(item => item.id === stableId);
    if (!row) {
      const candidates = manualSameName(dealer.name);
      if (names.get(dealer.name) === 1 && candidates.length === 1) row = candidates[0];
      else {
        row = rows.find(blank);
        if (!row) {
          if (rows.length >= 50) return unchanged('limit');
          row = { id: stableId, name: '', buyCount: null, sellCount: null, buyExempt: null, yardExempt: null, lightCount: null, buyFee: null, sellFee: null, yardFee: null, memo: '' }; rows.push(row);
        }
      }
      row.id = stableId;
    }
    row.name = dealer.name;
    for (const field of ['buyCount', 'sellCount']) if (dealer[field] !== null) row[field] = dealer[field];
    if (dealer.buyCount === null || dealer.sellCount === null) unconfirmed.push({ memberId: dealer.memberId, missingPurchaseDates: dealer.missingPurchaseDates, missingSoldDates: dealer.missingSoldDates });
  }
  // v2.361: ambiguity is derived from the resulting rows on every application, not
  // only when a linked row is first created. A remaining unlinked row with a member's
  // name may hold the same deposit as the automatic row, so it stays unresolved until
  // the user deletes or renames it.
  const ambiguousNames = [], ambiguousMembers = [];
  for (const dealer of snapshot.dealers) if (manualSameName(dealer.name).length) { ambiguousNames.push(dealer.name); ambiguousMembers.push(dealer.memberId); }
  const origins = {};
  for (const row of rows) if (dealerMemberId(row.id)) origins[row.id] = originalIds.get(row) ?? null;
  book.dealers = rows;
  const normalized = normalizeBook(book);
  return { book: normalized, changed: JSON.stringify(normalized) !== before, applied: true, status: unconfirmed.length ? 'unconfirmed' : 'ready', unconfirmed, ambiguousNames: [...new Set(ambiguousNames)], ambiguousMembers, origins };
}
