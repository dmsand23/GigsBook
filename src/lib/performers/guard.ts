// src/lib/performers/guard.ts - autentikasi + pembatasan laju bersama untuk route /api/performers*.
// Pola sama dengan /api/places: token Supabase (Bearer) divalidasi server Supabase, hasil di-cache 60 detik,
// percobaan gagal per IP dibatasi. Memori per instance serverless (upaya terbaik).
import { createClient } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';
import { DICTIONARIES, LANGUAGE_COOKIE, isLanguage, type Language } from '@/lib/i18n/dictionaries';

const authCache = new Map<string, { userId: string; until: number }>();
const hits = new Map<string, number[]>();
const failedByIp = new Map<string, number[]>();
const RATE_WINDOW_MS = 60_000;
const FAIL_MAX = 20;
const MAX_TOKEN_LENGTH = 4096;

export const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });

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

const recent = (list: number[] | undefined, now: number) => (list ?? []).filter((t) => now - t < RATE_WINDOW_MS);

export interface GuardOk { ok: true; userId: string; language: Language; errors: (typeof DICTIONARIES)['id']['errors'] }

/** Kembalikan { ok: true, ... } bila boleh lanjut, atau { ok: false, response } (401/429). `bucket` memisahkan kuota per route. */
export async function guard(req: NextRequest, bucket: string, maxPerMinute: number): Promise<GuardOk | { ok: false; response: NextResponse }> {
  const cookieLanguage = req.cookies.get(LANGUAGE_COOKIE)?.value;
  const language: Language = isLanguage(cookieLanguage) ? cookieLanguage : 'id';
  const errors = DICTIONARIES[language].errors;
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  const now = Date.now();
  if (recent(failedByIp.get(ip), now).length >= FAIL_MAX) {
    return { ok: false, response: json({ error: 'rate_limited', message: errors.tooManySearches }, 429) };
  }
  const userId = await authenticate(req);
  if (!userId) {
    const r = recent(failedByIp.get(ip), now);
    r.push(now);
    failedByIp.set(ip, r);
    if (failedByIp.size > 500) failedByIp.clear();
    return { ok: false, response: json({ error: 'unauthorized', message: errors.sessionInvalidReload }, 401) };
  }
  const key = `${bucket}:${userId}`;
  const r = recent(hits.get(key), now);
  r.push(now);
  hits.set(key, r);
  if (hits.size > 1000) hits.clear();
  if (r.length > maxPerMinute) return { ok: false, response: json({ error: 'rate_limited', message: errors.tooManySearches }, 429) };
  return { ok: true, userId, language, errors };
}
