// next.config.ts - header keamanan untuk produksi.
import type { NextConfig } from 'next';

// CSP dipasang per-permintaan (dengan nonce) oleh src/middleware.ts, susunannya di src/lib/csp.ts.

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: {
    // Root layout membaca cookie bahasa, jadi halaman aplikasi ter-render dinamis di server.
    // Tanpa ini, cache router untuk halaman dinamis kedaluwarsa seketika (bawaan Next 15 = 0 detik)
    // sehingga SETIAP klik navigasi menunggu jawaban server dulu -> terasa delay/patah-patah.
    // Halaman aplikasi isinya komponen client + data dari konteks (sudah terdekripsi di perangkat),
    // jadi payload halamannya aman di-cache beberapa menit; data tetap selalu dari konteks terbaru.
    staleTimes: { dynamic: 60, static: 300 },
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()' },
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
        ],
      },
    ];
  },
};

export default nextConfig;
