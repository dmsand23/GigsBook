// src/app/api/performers/route.ts - autocomplete nama performer dari Google Sheets (DATABASE_PERFORMER).
// Mengapa lewat server: (1) GOOGLE_SHEETS_API_KEY tetap rahasia (env server, tanpa NEXT_PUBLIC_), (2) browser tidak
// menghubungi Google langsung (CSP connect-src tetap ketat), (3) hanya pengguna yang login yang bisa memakainya,
// (4) browser hanya menerima nama + alias yang cocok (maks. 8), bukan seluruh database.
import { createClient } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';
import { PerformerSourceError, loadPerformers } from '@/lib/performers/source';
import { searchPerformers } from '@/lib/performers/sheet';
import { DICTIONARIES, LANGUAGE_COOKIE, isLanguage, type Language } from '@/lib/i18n/dictionaries';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MIN_CHARS = 2;
const MAX_CHARS = 80;
const LIMIT = 8;
const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

// Penyimpanan memori per instance serverless (upaya terbaik), pola sama dengan /api/places.
const authCache = new Map<string, { userId: string; until: number }>();
const hits = new Map<string, number[]>();
const failedByIp = new Map<string, number[]>();
const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 60; // permintaan per pengguna per menit
const FAIL_MAX = 20; // token salah/kosong per IP per menit
const MAX_TOKEN_LENGTH = 4096;

async function authenticate(req: NextRequest): Promise<string | null> {
  const token = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') ?? '')?.[1];
  if (!token || token.length > MAX_TOKEN_LENGTH) return null;
  const cached = authCache.get(token);
  if (cached && cached.until > Date.now()) return cached.userId;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !anon) return null;
  const supabase = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return null;
  if (authCache.size > 200) authCache.clear();
  authCache.set(token, { userId: data.user.id, until: Date.now() + 60_000 });
  return data.user.id;
}

const clientIp = (req: NextRequest) => req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';

function tooManyFailures(ip: string): boolean {
  const now = Date.now();
  return (failedByIp.get(ip) ?? []).filter((t) => now - t < RATE_WINDOW_MS).length >= FAIL_MAX;
}
function recordFailure(ip: string) {
  const now = Date.now();
  const recent = (failedByIp.get(ip) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  recent.push(now);
  failedByIp.set(ip, recent);
  if (failedByIp.size > 500) failedByIp.clear();
}
function rateLimited(userId: string): boolean {
  const now = Date.now();
  const recent = (hits.get(userId) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  recent.push(now);
  hits.set(userId, recent);
  if (hits.size > 500) hits.clear();
  return recent.length > RATE_MAX;
}

export async function GET(req: NextRequest) {
  const cookieLanguage = req.cookies.get(LANGUAGE_COOKIE)?.value;
  const language: Language = isLanguage(cookieLanguage) ? cookieLanguage : 'id';
  const errText = DICTIONARIES[language].errors;
  const ip = clientIp(req);
  if (tooManyFailures(ip)) return json({ error: 'rate_limited', message: errText.tooManySearches }, 429);
  const userId = await authenticate(req);
  if (!userId) {
    recordFailure(ip);
    return json({ error: 'unauthorized', message: errText.sessionInvalidReload }, 401);
  }
  if (rateLimited(userId)) return json({ error: 'rate_limited', message: errText.tooManySearches }, 429);

  const q = (req.nextUrl.searchParams.get('q') ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_CHARS);
  if (q.length < MIN_CHARS) return json({ results: [] });

  try {
    const all = await loadPerformers({
      PERFORMER_SHEET_ID: process.env.PERFORMER_SHEET_ID,
      GOOGLE_SHEETS_API_KEY: process.env.GOOGLE_SHEETS_API_KEY,
      PERFORMER_SHEET_TABS: process.env.PERFORMER_SHEET_TABS,
    });
    return json({ results: searchPerformers(all, q, LIMIT).map((p, i) => ({ id: `${i}:${p.name}`, name: p.name, alias: p.alias })) });
  } catch (err) {
    const e = err instanceof PerformerSourceError ? err : null;
    // Log server-side (Vercel > Logs): 403 = key salah/Sheets API belum aktif; 400/404 = sheet bukan Google Sheets asli atau belum dibagikan.
    console.error('[api/performers] gagal', e ? `${e.code} ${e.status ?? ''} ${e.message}` : err);
    return json({ error: 'provider_error', message: errText.performersServiceDown }, 502);
  }
}
