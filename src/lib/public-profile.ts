// src/lib/public-profile.ts - aturan username + pembuatan salinan publik sebuah event (TANPA biaya).
// Murni (tanpa Supabase/React) agar bisa diuji dengan `tsx`.
import { isPerformerWatched, performerKey, type EventPayload } from '@/lib/schemas/event';
import { currentT } from '@/lib/i18n/dictionaries';

export const USERNAME_RE = /^[a-z0-9_]{3,24}$/;
/** Harus sama dengan daftar di supabase/migrations/0002_public_profiles.sql. */
export const RESERVED_USERNAMES = [
  'admin', 'api', 'app', 'auth', 'dashboard', 'events', 'forgot-password', 'login', 'register',
  'reset-password', 'settings', 'statistics', 'performers', 'vault', 'u', 'gigsbook', 'support', 'help', 'about',
] as const;

/** "@Nama_Ku " -> "nama_ku" */
export function normalizeUsername(raw: string): string {
  return raw.normalize('NFKC').trim().replace(/^@+/, '').toLowerCase();
}

/** Pesan galat untuk username (sudah dinormalisasi), atau null bila valid. */
export function validateUsername(username: string): string | null {
  if (username.length < 3) return currentT().errors.usernameTooShort;
  if (username.length > 24) return currentT().errors.usernameTooLong;
  if (!USERNAME_RE.test(username)) return currentT().errors.usernameInvalidChars;
  if ((RESERVED_USERNAMES as readonly string[]).includes(username)) return currentT().errors.usernameReserved;
  return null;
}

/** Isi publik satu event. Sengaja HANYA field di bawah ini: tidak ada tiket, harga, biaya, refund, catatan, alamat. */
export interface PublicEventSnapshot {
  name: string;
  date_start: string;
  date_end: string;
  venue: string;
  city: string;
  category: string;
  performers: string[];
}

const clip = (s: string, n: number) => s.trim().slice(0, n);

/** null = event ini tidak boleh dibagikan (bukan "hadir", atau festival tanpa hari yang dihadiri). */
export function buildPublicSnapshot(p: EventPayload): PublicEventSnapshot | null {
  if (p.attendance !== 'attended') return null;
  let dates: string[];
  if (p.festival) {
    dates = p.festival.days.filter((d) => d.attended !== false).map((d) => d.date).sort();
    if (dates.length === 0) return null;
  } else {
    dates = [p.date];
  }
  const seen = new Set<string>();
  const performers: string[] = [];
  for (const x of p.performers) {
    if (!isPerformerWatched(p, x)) continue; // hanya yang benar-benar ditonton
    const k = performerKey(x.name);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    performers.push(clip(x.name, 80));
  }
  return {
    name: clip(p.name, 120),
    date_start: dates[0],
    date_end: dates[dates.length - 1],
    venue: clip(p.venue, 120),
    city: clip(p.city, 80),
    category: clip(p.category, 40) || 'Lainnya',
    performers: performers.slice(0, 100),
  };
}
