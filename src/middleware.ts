// src/middleware.ts - memasang Content-Security-Policy ber-nonce di setiap halaman (hanya produksi).
// Next.js membaca nonce dari header permintaan ini dan otomatis memasangnya pada skrip miliknya.
// Tidak membaca/menulis sesi login dan tidak mengalihkan apa pun: hanya menambah header.
import { NextResponse, type NextRequest } from 'next/server';
import { buildCsp } from '@/lib/csp';

export function middleware(request: NextRequest) {
  if (process.env.NODE_ENV !== 'production') return NextResponse.next(); // mode dev butuh eval untuk hot reload

  const nonce = btoa(crypto.randomUUID());
  const csp = buildCsp(nonce);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

export const config = {
  matcher: [
    {
      // Semua halaman; tidak untuk API, berkas statis, dan gambar. Prefetch tautan dilewati (tidak memuat skrip).
      source: '/((?!api|_next/static|_next/image|favicon.png|logo.png).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
