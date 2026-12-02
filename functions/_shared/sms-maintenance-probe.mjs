// Temporary, dual-secret server-only diagnostic. Remove after the one read.
import { operatorBalanceProbe } from './operator-services.js';

const MAINTENANCE_HASH = 'b61f4c8f994d3c5506af43b3ac3fa24606f193b58858ffd70a78fe845041a53e';
const MAINTENANCE_EXPIRES_AT = 1796201230660;
const PROBE_URL = 'https://s-note.pages.dev/api/customer-intake?diagnostic=sms';
const PROBE_ORIGIN = 'https://s-note.pages.dev';
const encoder = new TextEncoder();

function equalConstantTime(value, expected) {
  const actualBytes = encoder.encode(value), expectedBytes = encoder.encode(expected);
  let different = actualBytes.length ^ expectedBytes.length;
  for (let index = 0; index < expectedBytes.length; index++) different |= (actualBytes[index] || 0) ^ expectedBytes[index];
  return different === 0;
}
function serviceRoleKey(env) {
  const configured = env?.SUPABASE_SERVICE_ROLE_KEY;
  const value = typeof configured === 'string' ? configured.trim() : null;
  if (typeof value !== 'string' || value.length < 30 || value.length > 8192 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const payload = value.split('.')[1].replaceAll('-', '+').replaceAll('_', '/');
    const decoded = JSON.parse(atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, '=')));
    return decoded?.role === 'service_role' ? value : null;
  } catch { return null; }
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
  const key = serviceRoleKey(env), bearer = request.headers.get('Authorization') || '', nonce = request.headers.get('x-snote-maintenance') || '';
  if (!key || bearer.length > 8200 || !/^[\x21-\x7e]{32,256}$/.test(nonce)) return deny();
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(nonce)));
  const digest = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  if (!equalConstantTime(bearer, 'Bearer ' + key) || !equalConstantTime(digest, MAINTENANCE_HASH)) return deny();
  if (Date.now() >= MAINTENANCE_EXPIRES_AT) return deny();
  try {
    const provider = await operatorBalanceProbe(env, { canFetch: () => Date.now() < MAINTENANCE_EXPIRES_AT });
    if (Date.now() >= MAINTENANCE_EXPIRES_AT) return deny();
    return response({ ok: true, provider });
  }
  catch { return response({ ok: false }, 502); }
}
