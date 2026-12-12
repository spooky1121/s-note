// Build the generated modules with scripts/build-google-calendar-function.mjs.
// No SDK or third-party dependency is required by this function.
import { handleGoogleCalendarRequest } from './generated/google-calendar-runtime.mjs';
import { resolveCalendarSupabaseKeys } from './generated/google-calendar-repository.mjs';
declare const EdgeRuntime: { waitUntil(work: Promise<unknown>): void };

const names = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_ANON_KEY',
  'SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_SECRET_KEYS',
  'GOOGLE_CALENDAR_CLIENT_ID', 'GOOGLE_CALENDAR_CLIENT_SECRET',
  'GOOGLE_CALENDAR_ENCRYPTION_KEY', 'GOOGLE_CALENDAR_WORKER_SECRET',
  'GOOGLE_CALENDAR_PUBLIC_ORIGIN', 'GOOGLE_CALENDAR_REDIRECT_URI',
  'GOOGLE_CALENDAR_WEBHOOK_URL'];
const rawEnv = Object.fromEntries(names.map(name => [name, Deno.env.get(name) || '']));
let env = rawEnv;
try {
  const keys = resolveCalendarSupabaseKeys(rawEnv);
  env = { ...rawEnv, SUPABASE_ANON_KEY: keys.publicKey, SUPABASE_SERVICE_ROLE_KEY: keys.serviceKey };
} catch {
  // Let the runtime return its safe setup-required response without making any
  // network request or leaking a malformed/missing dictionary in startup logs.
  env = { ...rawEnv, SUPABASE_ANON_KEY: '', SUPABASE_SERVICE_ROLE_KEY: '' };
}

Deno.serve((request: Request) => handleGoogleCalendarRequest(request, env, {
  // The worker is durable through the DB queue; waitUntil only accelerates it.
  waitUntil: (work: Promise<unknown>) => EdgeRuntime.waitUntil(work)
}));
