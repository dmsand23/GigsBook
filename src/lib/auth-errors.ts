// src/lib/auth-errors.ts - mengenali galat batas pengiriman email dari Supabase Auth (HTTP 429).
// Dua jenis yang berbeda:
//  - 'wait': batas per pengguna (mis. 1 email per 60 detik); pesan galat menyebut jumlah detiknya.
//  - 'busy': batas per PROYEK (email bawaan Supabase hanya 2 email per jam untuk seluruh proyek);
//            tidak ada hitungan detik, dan menunggu 60 detik tidak membantu.
import type { Dictionary } from '@/lib/i18n/dictionaries';

interface AuthErrorLike { status?: number; code?: string; message?: string }

export type EmailLimit = { kind: 'wait'; seconds: number } | { kind: 'busy' };

export function classifyEmailLimit(error: AuthErrorLike | null | undefined): EmailLimit | null {
  if (!error) return null;
  if (error.status !== 429 && error.code !== 'over_email_send_rate_limit') return null;
  const seconds = /(\d+)\s*seconds?/i.exec(error.message ?? '')?.[1];
  return seconds ? { kind: 'wait', seconds: Number(seconds) } : { kind: 'busy' };
}

/** Pesan untuk pengguna bila galatnya batas email; null bila galat lain. */
export function emailLimitMessage(error: AuthErrorLike | null | undefined, t: Dictionary): string | null {
  const limit = classifyEmailLimit(error);
  if (!limit) return null;
  return limit.kind === 'wait' ? t.auth.emailWait : t.auth.emailBusy;
}
