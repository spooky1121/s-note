// Temporary, dual-secret server-only diagnostic. Remove after the one read.
import { operatorBalanceProbe } from './operator-services.js';

const MAINTENANCE_HASH = '0aa20de66cb159fb82ae675e92fc601f069891ff8f28df7681bf67d7c1ed7fb3';
const MAINTENANCE_PROOF_HASH = '1f88a0c5e9f2c4f863db9666c9d1672f7a4fa5ef3a09839ad3c354c2abd3d893';
const MAINTENANCE_EXPIRES_AT = 1796203308469;
const PROBE_URL = 'https://s-note.pages.dev/api/customer-intake?diagnostic=sms';
const PROBE_ORIGIN = 'https://s-note.pages.dev';
const encoder = new TextEncoder();

function equalConstantTime(value, expected) {
  const actualBytes = encoder.encode(value), expectedBytes = encoder.encode(expected);
  let different = actualBytes.length ^ expectedBytes.length;
  for (let index = 0; index < expectedBytes.length; index++) different |= (actualBytes[index] || 0) ^ expectedBytes[index];
  return different === 0;
}
async function sha256(value) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}
function response(value, status = 200) {
  return Response.json(value, { status, headers: {
    'Cache-Control': 'no-store, private, max-age=0', 'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Cross-Origin-Resource-Policy': 'same-origin',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'"
  } });
}
export async function smsMaintenanceProbe(request, env) {
  const deny = () => response({ ok: false }, 403);
  if (request.method !== 'GET' || request.url !== PROBE_URL || Date.now() >= MAINTENANCE_EXPIRES_AT) return deny();
  const origin = request.headers.get('Origin'), site = request.headers.get('Sec-Fetch-Site')?.toLowerCase();
  if (origin !== null && origin !== PROBE_ORIGIN || site && !['none', 'same-origin'].includes(site)) return deny();
  const nonce = request.headers.get('x-snote-maintenance') || '', proof = request.headers.get('x-snote-maintenance-proof') || '';
  if (!/^[a-f0-9]{64}$/.test(MAINTENANCE_PROOF_HASH) || !/^[\x21-\x7e]{32,256}$/.test(nonce) || !/^[a-f0-9]{64}$/.test(proof)) return deny();
  const [nonceDigest, proofDigest] = await Promise.all([sha256(nonce), sha256(proof)]);
  const nonceMatches = equalConstantTime(nonceDigest, MAINTENANCE_HASH), proofMatches = equalConstantTime(proofDigest, MAINTENANCE_PROOF_HASH);
  if (!nonceMatches || !proofMatches) return deny();
  if (Date.now() >= MAINTENANCE_EXPIRES_AT) return deny();
  try {
    const provider = await operatorBalanceProbe(env, { canFetch: () => Date.now() < MAINTENANCE_EXPIRES_AT });
    if (Date.now() >= MAINTENANCE_EXPIRES_AT) return deny();
    return response({ ok: true, provider });
  }
  catch { return response({ ok: false }, 502); }
}
