// src/lib/safe-redirect.ts - validasi tujuan pengalihan (parameter ?next=) agar tidak bisa dipakai membuka situs lain.
// Murni (tanpa React/Next) agar bisa diuji dengan `tsx`.
const BASE = 'https://internal.invalid';

/**
 * Hanya menerima path internal ("/dashboard", "/settings/account?x=1"). Semua yang lain -> `fallback`.
 * Menolak: "//evil.com", "/\evil.com" (browser menganggap \ sebagai /), karakter kontrol, skema (javascript:, https:),
 * dan nilai yang setelah di-parse ternyata menunjuk origin lain.
 */
export function safeNextPath(value: string | null | undefined, fallback = '/dashboard'): string {
  if (!value || value.length > 512) return fallback;
  if (!value.startsWith('/') || value.startsWith('//')) return fallback;
  if (/[\\\u0000-\u001f\u007f]/.test(value)) return fallback;
  try {
    const url = new URL(value, BASE);
    if (url.origin !== BASE) return fallback;
    return url.pathname + url.search + url.hash;
  } catch {
    return fallback;
  }
}
