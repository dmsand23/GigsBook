// src/app/api/performers/photo/route.ts - foto performer lewat proxy server.
// Browser hanya mengirim NAMA performer; URL foto dicari server dari spreadsheet (bukan dari input pengguna), jadi ini
// bukan proxy terbuka. Gambar diambil dengan perlindungan SSRF (lihat lib/performers/photo.ts) lalu diteruskan dari domain
// sendiri, sehingga CSP img-src tidak perlu dilonggarkan. 404 = performer tidak punya foto (UI menampilkan inisial).
import { type NextRequest } from 'next/server';
import { loadPerformers } from '@/lib/performers/source';
import { findPerformer, searchKey } from '@/lib/performers/sheet';
import { fetchPhoto } from '@/lib/performers/photo';
import { guard, json } from '@/lib/performers/guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const HIT_TTL_MS = 60 * 60_000;
const MISS_TTL_MS = 5 * 60_000;
const MAX_CACHE = 30;
const cache = new Map<string, { at: number; photo: { type: string; bytes: ArrayBuffer } | null }>();

export async function GET(req: NextRequest) {
  const g = await guard(req, 'photo', 240);
  if (!g.ok) return g.response;

  const name = (req.nextUrl.searchParams.get('name') ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const key = searchKey(name);
  if (key.length < 2) return json({ error: 'not_found' }, 404);

  let entry = cache.get(key);
  if (!entry || Date.now() - entry.at > (entry.photo ? HIT_TTL_MS : MISS_TTL_MS)) {
    let photo: { type: string; bytes: ArrayBuffer } | null = null;
    try {
      const all = await loadPerformers({
        PERFORMER_SHEET_ID: process.env.PERFORMER_SHEET_ID,
        GOOGLE_SHEETS_API_KEY: process.env.GOOGLE_SHEETS_API_KEY,
        PERFORMER_SHEET_TABS: process.env.PERFORMER_SHEET_TABS,
      });
      const url = findPerformer(all, name)?.photo;
      if (url) photo = await fetchPhoto(url);
    } catch (err) {
      console.error('[api/performers/photo] gagal memuat database performer', (err as Error).name);
      return json({ error: 'provider_error' }, 502); // sementara; jangan di-cache sebagai "tidak ada foto"
    }
    if (cache.size >= MAX_CACHE) cache.clear();
    entry = { at: Date.now(), photo };
    cache.set(key, entry);
  }
  if (!entry.photo) return json({ error: 'not_found' }, 404);
  return new Response(entry.photo.bytes, {
    headers: {
      'Content-Type': entry.photo.type,
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'",
    },
  });
}
