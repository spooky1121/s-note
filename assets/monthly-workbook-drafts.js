/** v2.361 per-tab monthly drafts.
 * Each browser tab writes only its own key. A draft is offered to another tab only
 * when its writer has released its lease or stopped renewing it, and the legacy
 * shared v1 key is adopted without deleting a copy that changed after it was read.
 * Storage objects are injected so the module is testable without a browser. */
export const DRAFT_VERSION = 2;
export const LEASE_MS = 120000;
const PREFIX = 'snote.monthly-workbook.v2:';
const LEGACY_PREFIX = 'snote.monthly-workbook.v1:';
const LEASE_PREFIX = 'snote.monthly-workbook.tab-lease:';
const TAB_KEY = 'snote.monthly-workbook.tab';
const TAB_PATTERN = /^[A-Za-z0-9-]{8,80}$/;

function scopePart(scope) {
  return [scope.mode, scope.companyId, scope.userId].map(value => encodeURIComponent(String(value))).join(':');
}
function readJSON(storage, key) {
  let raw = null;
  try { raw = storage.getItem(key); } catch { return { raw: null, value: null }; }
  if (raw === null) return { raw: null, value: null };
  try { return { raw, value: JSON.parse(raw) }; } catch { return { raw, value: null }; }
}

export function createDraftStore({ local, session, now = () => Date.now(), randomId = () => globalThis.crypto.randomUUID(), validate = () => true } = {}) {
  if (!local || !session) throw new TypeError('Draft storage is required.');
  const instance = randomId();
  let tab = null;
  function lease(id) { return readJSON(local, LEASE_PREFIX + id).value; }
  function claimable(id) {
    const value = lease(id);
    return !value || value.released === true || value.instance === instance || !Number.isFinite(value.at) || now() - value.at > LEASE_MS;
  }
  function renew(released = false) {
    if (!tab) return;
    try { local.setItem(LEASE_PREFIX + tab, JSON.stringify({ instance, at: now(), released })); } catch { /* Drafts still work without a lease. */ }
  }
  /** A reload keeps its sessionStorage tab ID; a duplicated tab whose source is alive gets a new one. */
  function tabId() {
    if (tab) return tab;
    let stored = null;
    try { stored = session.getItem(TAB_KEY); } catch { stored = null; }
    tab = typeof stored === 'string' && TAB_PATTERN.test(stored) && claimable(stored) ? stored : randomId();
    try { session.setItem(TAB_KEY, tab); } catch { /* Same-page drafts remain separate. */ }
    renew();
    return tab;
  }
  const ownKey = (scope, month) => PREFIX + scopePart(scope) + ':' + month + ':' + tabId();
  const legacyKey = (scope, month) => LEGACY_PREFIX + scopePart(scope) + ':' + month;
  function usable(value, month) {
    return !!value && (value.version === 1 || value.version === DRAFT_VERSION) && value.month === month && validate(value.book);
  }
  function keys() {
    const result = [];
    try { for (let index = 0; index < local.length; index++) { const key = local.key(index); if (typeof key === 'string') result.push(key); } } catch { /* No other drafts. */ }
    return result;
  }
  /** Own draft first, then an abandoned tab's draft, then the shared v1 draft. */
  function read(scope, month) {
    const own = ownKey(scope, month), mine = readJSON(local, own);
    if (usable(mine.value, month)) return { record: mine.value, source: { kind: 'own', key: own, raw: mine.raw } };
    const prefix = PREFIX + scopePart(scope) + ':' + month + ':';
    const orphans = [];
    for (const key of keys()) {
      if (!key.startsWith(prefix) || key === own) continue;
      const other = key.slice(prefix.length);
      if (!TAB_PATTERN.test(other) || !claimable(other)) continue;
      const found = readJSON(local, key);
      if (usable(found.value, month)) orphans.push({ record: found.value, source: { kind: 'orphan', key, raw: found.raw } });
    }
    orphans.sort((left, right) => String(right.record.savedAt || '').localeCompare(String(left.record.savedAt || '')));
    if (orphans.length) return orphans[0];
    const legacy = legacyKey(scope, month), old = readJSON(local, legacy);
    if (usable(old.value, month)) return { record: old.value, source: { kind: 'legacy', key: legacy, raw: old.raw } };
    return null;
  }
  function write(scope, month, record) {
    local.setItem(ownKey(scope, month), JSON.stringify({ ...record, version: DRAFT_VERSION, tab: tabId() }));
    renew();
  }
  /** Removes only this tab's draft. */
  function remove(scope, month) {
    try { local.removeItem(ownKey(scope, month)); } catch { /* Server saving remains available. */ }
  }
  /** Retires an adopted or discarded orphan/legacy draft only if nobody changed it since it was read. */
  function release(source) {
    if (!source || source.kind === 'own' || typeof source.key !== 'string') return false;
    // An orphan whose writer became active again belongs to that tab once more.
    if (source.kind === 'orphan') { const other = source.key.slice(source.key.lastIndexOf(':') + 1); if (!TAB_PATTERN.test(other) || !claimable(other)) return false; }
    try {
      if (local.getItem(source.key) !== source.raw) return false;
      local.removeItem(source.key);
      return true;
    } catch { return false; }
  }
  return Object.freeze({ tabId, read, write, remove, release, renew: () => renew(false), suspend: () => renew(true), ownKey, legacyKey });
}
