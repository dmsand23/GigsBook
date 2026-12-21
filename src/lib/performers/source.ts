// src/lib/performers/source.ts - pengambil data performer dari Google Sheets (HANYA dipanggil dari sisi server).
// Memakai Google Sheets API v4 dengan API key yang disimpan di env server (tanpa NEXT_PUBLIC_), jadi key tidak pernah
// sampai ke browser. Hasil di-cache di memori beberapa menit (cukup "terbaru" tanpa membebani kuota Google);
// bila Google sedang gagal, cache lama tetap dipakai agar autocomplete tidak mati.
import { dedupePerformers, parseTab, type PerformerEntry } from '@/lib/performers/sheet';

export class PerformerSourceError extends Error {
  constructor(message: string, public code: 'not_configured' | 'upstream', public status?: number) {
    super(message);
    this.name = 'PerformerSourceError';
  }
}

export interface PerformerEnv {
  /** ID spreadsheet (bagian antara /d/ dan /edit pada URL). */
  PERFORMER_SHEET_ID?: string;
  /** API key Google (Sheets API aktif, dibatasi ke Google Sheets API). Server-only. */
  GOOGLE_SHEETS_API_KEY?: string;
  /** Opsional: nama tab dipisah koma. Kosong = semua tab. */
  PERFORMER_SHEET_TABS?: string;
}

const API = 'https://sheets.googleapis.com/v4/spreadsheets';
const TIMEOUT_MS = 8000;
const CACHE_TTL_MS = 5 * 60_000;

let cache: { at: number; key: string; entries: PerformerEntry[] } | null = null;
let inflight: Promise<PerformerEntry[]> | null = null;

async function getJson(url: string, apiKey: string): Promise<unknown> {
  let res: Response;
  try {
    // Key dikirim lewat header (bukan query string) supaya tidak ikut tercatat di log URL.
    res = await fetch(url, { headers: { 'x-goog-api-key': apiKey }, signal: AbortSignal.timeout(TIMEOUT_MS), cache: 'no-store' });
  } catch (err) {
    throw new PerformerSourceError(`Google Sheets tidak terjangkau (${(err as Error).name})`, 'upstream');
  }
  if (!res.ok) throw new PerformerSourceError(`Google Sheets membalas status ${res.status}`, 'upstream', res.status);
  try { return await res.json(); } catch { throw new PerformerSourceError('Balasan Google Sheets bukan JSON', 'upstream', res.status); }
}

async function fetchAll(env: PerformerEnv): Promise<PerformerEntry[]> {
  const id = env.PERFORMER_SHEET_ID?.trim();
  const key = env.GOOGLE_SHEETS_API_KEY?.trim();
  if (!id || !key) throw new PerformerSourceError('PERFORMER_SHEET_ID / GOOGLE_SHEETS_API_KEY belum diisi', 'not_configured');
  if (!/^[A-Za-z0-9_-]{10,100}$/.test(id)) throw new PerformerSourceError('PERFORMER_SHEET_ID tidak valid', 'not_configured');

  const meta = (await getJson(`${API}/${id}?fields=sheets.properties.title`, key)) as
    | { sheets?: { properties?: { title?: string } }[] } | null;
  let tabs = (meta?.sheets ?? []).map((s) => s.properties?.title).filter((t): t is string => !!t);
  const only = env.PERFORMER_SHEET_TABS?.split(',').map((s) => s.trim()).filter(Boolean);
  if (only?.length) tabs = tabs.filter((t) => only.includes(t));
  if (tabs.length === 0) return [];

  const qs = tabs.map((t) => `ranges=${encodeURIComponent(`'${t.replace(/'/g, "''")}'!A:Z`)}`).join('&');
  const data = (await getJson(`${API}/${id}/values:batchGet?majorDimension=ROWS&${qs}`, key)) as
    | { valueRanges?: { values?: unknown[][] }[] } | null;
  return dedupePerformers((data?.valueRanges ?? []).map((r) => parseTab(r.values ?? [])));
}

/** Daftar performer (sudah tanpa duplikat). Cache 5 menit; saat Google gagal dan ada cache lama, cache lama dipakai. */
export async function loadPerformers(env: PerformerEnv): Promise<PerformerEntry[]> {
  const cacheKey = `${env.PERFORMER_SHEET_ID}|${env.PERFORMER_SHEET_TABS ?? ''}`;
  if (cache && cache.key === cacheKey && Date.now() - cache.at < CACHE_TTL_MS) return cache.entries;
  if (!inflight) {
    inflight = fetchAll(env)
      .then((entries) => { cache = { at: Date.now(), key: cacheKey, entries }; return entries; })
      .catch((err) => {
        if (cache && cache.key === cacheKey) return cache.entries;
        throw err;
      })
      .finally(() => { inflight = null; });
  }
  return inflight;
}
