// src/lib/csp.ts - susunan Content-Security-Policy. Murni (tanpa Next/React) agar bisa diuji dengan `tsx`.
// Skrip: hanya dari domain sendiri + skrip inline yang membawa nonce acak per permintaan (dibuat di src/middleware.ts).
// Tidak ada 'unsafe-inline' / 'unsafe-eval' untuk skrip, jadi skrip suntikan (XSS) tidak akan dijalankan browser.
// style-src tetap 'unsafe-inline' karena React/Next memakai atribut style inline; risikonya jauh lebih kecil daripada skrip.
export function buildCsp(nonce: string): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}'`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    // Pencarian lokasi lewat /api/places (same-origin), bukan langsung dari browser.
    "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    'upgrade-insecure-requests',
  ].join('; ');
}
