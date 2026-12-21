// src/app/api/performers/route.ts - autocomplete nama performer dari Google Sheets (DATABASE_PERFORMER).
// Mengapa lewat server: (1) GOOGLE_SHEETS_API_KEY tetap rahasia (env server, tanpa NEXT_PUBLIC_), (2) browser tidak
// menghubungi Google langsung (CSP connect-src tetap ketat), (3) hanya pengguna yang login yang bisa memakainya,
// (4) browser hanya menerima nama + alias yang cocok (maks. 8) dan penanda ada-tidaknya foto, bukan seluruh database.
import { type NextRequest } from 'next/server';
import { PerformerSourceError, loadPerformers } from '@/lib/performers/source';
import { searchPerformers } from '@/lib/performers/sheet';
import { guard, json } from '@/lib/performers/guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MIN_CHARS = 2;
const MAX_CHARS = 80;
const LIMIT = 8;

export async function GET(req: NextRequest) {
  const g = await guard(req, 'search', 60);
  if (!g.ok) return g.response;

  const q = (req.nextUrl.searchParams.get('q') ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_CHARS);
  if (q.length < MIN_CHARS) return json({ results: [] });

  try {
    const all = await loadPerformers({
      PERFORMER_SHEET_ID: process.env.PERFORMER_SHEET_ID,
      GOOGLE_SHEETS_API_KEY: process.env.GOOGLE_SHEETS_API_KEY,
      PERFORMER_SHEET_TABS: process.env.PERFORMER_SHEET_TABS,
    });
    return json({
      results: searchPerformers(all, q, LIMIT).map((p, i) => ({ id: `${i}:${p.name}`, name: p.name, alias: p.alias, hasPhoto: !!p.photo })),
    });
  } catch (err) {
    const e = err instanceof PerformerSourceError ? err : null;
    // Log server-side (Vercel > Logs): 403 = key salah/Sheets API belum aktif; 400/404 = ID salah atau file masih .xlsx.
    console.error('[api/performers] gagal', e ? `${e.code} ${e.status ?? ''} ${e.message}` : err);
    return json({ error: 'provider_error', message: g.errors.performersServiceDown }, 502);
  }
}
