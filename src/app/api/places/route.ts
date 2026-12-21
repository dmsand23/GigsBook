// src/app/api/places/route.ts - proxy pencarian lokasi (autocomplete) untuk form event.
// Mengapa lewat server: (1) API key Google tetap rahasia (hanya env server, tanpa NEXT_PUBLIC_), (2) browser tidak
// perlu menghubungi pihak ketiga langsung (CSP connect-src tetap ketat), (3) hanya pengguna yang login yang bisa
// memakai kuota pencarian. Yang diteruskan ke penyedia HANYA teks pencarian, tanpa identitas pengguna.
import { createClient } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';
import { ProviderError, searchPlaces, type SearchResult } from '@/lib/places/providers';
import { DICTIONARIES, LANGUAGE_COOKIE, isLanguage, type Language } from '@/lib/i18n/dictionaries';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MIN_CHARS = 3;
const MAX_CHARS = 120;
const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

// --- Penyimpanan memori per instance serverless (upaya terbaik; kuota keras diatur di Google Cloud Console) ---
const authCache = new Map<string, { userId: string; until: number }>();
const hits = new Map<string, number[]>();
const resultCache = new Map<string, { at: number; value: SearchResult }>();
const failedByIp = new Map<string, number[]>();
const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 40; // permintaan per pengguna per menit
const FAIL_MAX = 20; // percobaan gagal (token salah/kosong) per IP per menit, sebelum Supabase Auth dihubungi lagi
const MAX_TOKEN_LENGTH = 4096; // JWT Supabase jauh lebih pendek; tolak input raksasa sebelum diproses
const CACHE_TTL_MS = 10 * 60_000;

async function authenticate(req: NextRequest): Promise<string | null> {
  const token = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') ?? '')?.[1];
  if (!token || token.length > MAX_TOKEN_LENGTH) return null;
  const cached = authCache.get(token);
  if (cached && cached.until > Date.now()) return cached.userId;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !anon) return null;
  const supabase = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await supabase.auth.getUser(token); // divalidasi oleh server Supabase
  if (error || !data.user) return null;
  if (authCache.size > 200) authCache.clear();
  authCache.set(token, { userId: data.user.id, until: Date.now() + 60_000 });
  return data.user.id;
}

// Di Vercel, x-forwarded-for diisi oleh platform (bukan oleh klien).
function clientIp(req: NextRequest): string {
  return req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
}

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
  if (q.length < MIN_CHARS) return json({ provider: null, results: [] });

  const cacheKey = `${language}:${q.toLowerCase()}`;
  const hit = resultCache.get(cacheKey);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return json(hit.value);

  try {
    const value = await searchPlaces(q, { GOOGLE_MAPS_API_KEY: process.env.GOOGLE_MAPS_API_KEY }, language);
    if (resultCache.size > 200) resultCache.clear();
    resultCache.set(cacheKey, { at: Date.now(), value });
    return json(value);
  } catch (err) {
    const e = err instanceof ProviderError ? err : null;
    // Log di sisi server (terlihat di Vercel > Logs) untuk diagnosis: 403 = key salah/API belum aktif/billing belum aktif.
    console.error('[api/places] provider gagal', e ? `${e.provider} ${e.status ?? ''} ${e.message}` : err);
    return json({ error: 'provider_error', provider: e?.provider ?? null, message: errText.placesServiceDown }, 502);
  }
}
