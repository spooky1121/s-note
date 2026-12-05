import { findGloarAdvertisement } from './encar-id-gloar.mjs';
import { searchExternalAdvertisements } from './encar-id-search.mjs';

// Indexed evidence is an optional recovery path for this same fixed provider.
// A missing index result never establishes that an advertisement is absent.
const GLOAR = Object.freeze({ id: 'gloar', url: 'https://gloar-data.com/en/catalog', host: 'gloar-data.com' });
const PLATE = /^(?:(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주))?[0-9]{2,3}[가-힣][0-9]{4}$/u;
const ID = /^[1-9][0-9]{5,11}$/u;
const RECOVERABLE = new Set([
  'GLOAR_ACCESS_BLOCKED', 'GLOAR_SEARCH_UNCONFIRMED', 'GLOAR_INPUT_MISSING',
  'GLOAR_INPUT_UNAVAILABLE', 'GLOAR_INPUT_UNCONFIRMED', 'GLOAR_FOCUS_FAILED',
  'GLOAR_ENTER_FAILED', 'GLOAR_UNAVAILABLE'
]);
const failure = code => Object.assign(new Error(code), { code });
const aborted = () => Object.assign(failure('ABORTED'), { name: 'AbortError' });
function check(signal) { if (signal?.aborted) throw aborted(); }
function searchKey(env) {
  const key = typeof env?.TAVILY_API_KEY === 'string' ? env.TAVILY_API_KEY.trim() : '';
  return key && key.length <= 4096 && !/[^\x21-\x7e]/u.test(key) ? key : '';
}

// Presence and syntax only; this does not authenticate or consume search quota.
export function gloarIndexedFallbackConfigured(env = {}) { return !!searchKey(env); }

async function interruptible(operation, signal) {
  check(signal);
  if (!signal) return operation();
  let stop;
  const cancelled = new Promise((resolve, reject) => {
    stop = () => reject(aborted());
    signal.addEventListener('abort', stop, { once: true });
    if (signal.aborted) stop();
  });
  try { return await Promise.race([Promise.resolve().then(() => { check(signal); return operation(); }), cancelled]); }
  finally { signal.removeEventListener('abort', stop); }
}

function verified(result, plate, requireProvider = false) {
  if (!result || Array.isArray(result) || result.status !== 'found' || result.plate !== plate ||
      typeof result.id !== 'string' || !ID.test(result.id) ||
      (requireProvider ? result.provider !== 'gloar' : result.provider !== undefined && result.provider !== 'gloar')) return false;
  const source = result.sourceUrl;
  if (typeof source !== 'string' || source.length > 2048 || /[\s\\#\u0000-\u001f\u007f-\u009f]/u.test(source)) return false;
  try {
    const url = new URL(source), authority = /^https:\/\/([^/?#]+)/iu.exec(source)?.[1];
    return authority === GLOAR.host && url.protocol === 'https:' && url.hostname === GLOAR.host &&
      !url.port && !url.username && !url.password && !url.search && !url.hash && url.href === source &&
      /^\/en\/lot\/[A-Za-z0-9_-]+\/?$/u.test(url.pathname);
  } catch { return false; }
}

export async function findGloarAdvertisementWithIndexedFallback({
  plate, env = {}, signal, waitUntil,
  primary = findGloarAdvertisement, search = searchExternalAdvertisements
} = {}) {
  if (typeof plate !== 'string' || !PLATE.test(plate)) throw failure('INVALID_PLATE');
  check(signal);
  try {
    const result = await interruptible(() => primary({ plate, env, signal, waitUntil }), signal);
    check(signal);
    if (result?.status === 'found' && !verified(result, plate, true)) throw failure('GLOAR_ID_UNVERIFIED');
    return result;
  } catch (original) {
    check(signal);
    const apiKey = searchKey(env);
    if (original?.name === 'AbortError' || !RECOVERABLE.has(original?.code) || !apiKey) throw original;
    try {
      // The existing transport owns its eight-second Search/Extract bound.
      const result = await interruptible(() => search(GLOAR, { plate, signal, apiKey }), signal);
      check(signal);
      if (verified(result, plate)) return { status: 'found', plate, id: result.id, provider: 'gloar', sourceUrl: result.sourceUrl };
    } catch { /* Search misses and failures preserve the primary diagnosis. */ }
    check(signal);
    throw original;
  }
}
