// scripts/security-selftest.ts - uji pengalihan aman + susunan CSP. Jalankan: npm run test:security
import { safeNextPath } from '../src/lib/safe-redirect';
import { buildCsp } from '../src/lib/csp';

let failed = 0;
function check(name: string, cond: boolean) {
  if (!cond) { failed += 1; console.error('GAGAL:', name); }
}

// --- safeNextPath ---
const bad = [
  '//evil.com', '/\\evil.com', '/\\/evil.com', '\\\\evil.com', 'https://evil.com', 'http://evil.com/x',
  'javascript:alert(1)', 'evil.com', '', '/\tevil.com', '/\nevil.com', '/ok\r\n//evil.com', '/' + 'a'.repeat(600),
  'data:text/html,<script>', ' //evil.com', '/%0d%0a', '///evil.com',
];
for (const v of bad) {
  const out = safeNextPath(v);
  // "/%0d%0a" adalah path internal yang sah secara sintaks; sisanya harus jatuh ke fallback.
  if (v === '/%0d%0a') check('path ter-encode tetap internal', out.startsWith('/'));
  else check(`ditolak: ${JSON.stringify(v).slice(0, 40)}`, out === '/dashboard');
}
check('null -> fallback', safeNextPath(null) === '/dashboard');
check('undefined -> fallback', safeNextPath(undefined) === '/dashboard');
check('fallback khusus', safeNextPath('//x', '/login') === '/login');
check('path biasa lolos', safeNextPath('/reset-password') === '/reset-password');
check('path + query lolos', safeNextPath('/settings/account?tab=email') === '/settings/account?tab=email');
check('hash lolos', safeNextPath('/events/1#x') === '/events/1#x');
for (const v of ['/dashboard', '/reset-password', '/settings/account', '/events/abc/edit']) {
  check(`hasil selalu internal: ${v}`, new URL(safeNextPath(v), 'https://app.test').origin === 'https://app.test');
}

// --- CSP ---
const csp = buildCsp('NONCE123');
const dir = (name: string) => csp.split('; ').find((d) => d.startsWith(name + ' ')) ?? '';
check('script-src memuat nonce', dir('script-src').includes("'nonce-NONCE123'"));
check("script-src TANPA 'unsafe-inline'", !dir('script-src').includes('unsafe-inline'));
check("script-src TANPA 'unsafe-eval'", !dir('script-src').includes('unsafe-eval'));
check('script-src tidak memakai wildcard/https:', !/(\*|https:)/.test(dir('script-src')));
check("object-src 'none'", dir('object-src') === "object-src 'none'");
check("frame-ancestors 'none'", dir('frame-ancestors') === "frame-ancestors 'none'");
check("base-uri 'self'", dir('base-uri') === "base-uri 'self'");
check("form-action 'self'", dir('form-action') === "form-action 'self'");
check('connect-src hanya self + Supabase', dir('connect-src') === "connect-src 'self' https://*.supabase.co wss://*.supabase.co");
check('upgrade-insecure-requests aktif', csp.includes('upgrade-insecure-requests'));
check('nonce berbeda -> CSP berbeda', buildCsp('A') !== buildCsp('B'));

if (failed) { console.error(`security-selftest: ${failed} GAGAL`); process.exit(1); }
console.log('security-selftest: SEMUA LULUS');
