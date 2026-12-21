// src/lib/backup.ts
// Export/import. Tiga bentuk:
//  1. Backup terenkripsi (.json) - dilindungi password backup; portabel antar akun (dienkripsi ulang saat impor).
//  2. JSON teks biasa - TIDAK terenkripsi, untuk kepemilikan data.
//  3. CSV ringkasan - TIDAK terenkripsi, untuk spreadsheet.
import { z } from 'zod';
import { CryptoError, decryptJson, encryptJson, fromB64u, randomBytes, toB64u } from '@/lib/crypto/primitives';
import { KDF_ITERATIONS, MIN_PASSPHRASE_LENGTH } from '@/lib/crypto/vault';
import {
  attendanceLabel, categoryLabel, eventDateRange, eventPayloadSchema, eventTotals, isPerformerWatched,
  purchasePeriodLabel, ticketCategoryLabel, type EventPayload,
} from '@/lib/schemas/event';
import { currentT, fill } from '@/lib/i18n/dictionaries';

export const BACKUP_APP = 'music-event-tracker';
const BACKUP_AAD = 'backup:v1';

export interface BackupEvent {
  payload: EventPayload;
}
export interface BackupPlain {
  app: typeof BACKUP_APP;
  version: 1;
  exportedAt: string;
  customCategories: string[];
  events: BackupEvent[];
}

const encryptedFileSchema = z.object({
  app: z.literal(BACKUP_APP),
  format: z.literal('encrypted-backup'),
  version: z.literal(1),
  kdf: z.object({ name: z.literal('PBKDF2-SHA256'), iterations: z.number().int(), salt: z.string().max(100) }),
  iv: z.string().max(40),
  ciphertext: z.string(),
});
export type EncryptedBackupFile = z.infer<typeof encryptedFileSchema>;

const plainSchema = z.object({
  app: z.literal(BACKUP_APP),
  version: z.literal(1),
  exportedAt: z.string().optional(),
  customCategories: z.array(z.string().trim().min(1).max(40)).max(50).default([]),
  // Kunci lain per event (mis. poster dari backup lama) otomatis diabaikan oleh zod.
  events: z.array(z.object({ payload: z.unknown() })).max(5000),
});

export function buildBackup(events: BackupEvent[], customCategories: string[]): BackupPlain {
  return { app: BACKUP_APP, version: 1, exportedAt: new Date().toISOString(), customCategories, events };
}

async function backupKey(password: string, salt: Uint8Array, iterations: number) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: new Uint8Array(salt), iterations },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptBackup(plain: BackupPlain, password: string): Promise<EncryptedBackupFile> {
  if (password.normalize('NFKC').length < MIN_PASSPHRASE_LENGTH) {
    throw new CryptoError(fill(currentT().errors.weakBackupPassword, { min: MIN_PASSPHRASE_LENGTH }), 'WEAK_PASSPHRASE');
  }
  const salt = randomBytes(16);
  const key = await backupKey(password, salt, KDF_ITERATIONS);
  const enc = await encryptJson(key, plain, BACKUP_AAD);
  return {
    app: BACKUP_APP, format: 'encrypted-backup', version: 1,
    kdf: { name: 'PBKDF2-SHA256', iterations: KDF_ITERATIONS, salt: toB64u(salt) },
    iv: enc.iv, ciphertext: enc.ciphertext,
  };
}

export async function decryptBackup(file: EncryptedBackupFile, password: string): Promise<unknown> {
  // Batas iterasi mencegah file berbahaya membekukan browser (atau melemahkan KDF).
  if (file.kdf.iterations < KDF_ITERATIONS || file.kdf.iterations > 10_000_000) {
    throw new CryptoError(currentT().errors.invalidBackupParams, 'BAD_DATA');
  }
  try {
    const key = await backupKey(password, fromB64u(file.kdf.salt), file.kdf.iterations);
    return await decryptJson(key, { ciphertext: file.ciphertext, iv: file.iv }, BACKUP_AAD);
  } catch {
    throw new CryptoError(currentT().errors.wrongBackupPassword, 'BAD_KEY');
  }
}

export type ParsedBackup = { kind: 'plain'; data: unknown } | { kind: 'encrypted'; file: EncryptedBackupFile };

export function parseBackupText(text: string): ParsedBackup {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(currentT().errors.invalidJsonFile);
  }
  const enc = encryptedFileSchema.safeParse(json);
  if (enc.success) return { kind: 'encrypted', file: enc.data };
  if (json && typeof json === 'object' && (json as { app?: unknown }).app === BACKUP_APP) return { kind: 'plain', data: json };
  throw new Error(currentT().errors.notGigsBookBackup);
}

/** Validasi setiap event; yang tidak valid dilewati dan dihitung. */
export function validateBackup(data: unknown) {
  const top = plainSchema.safeParse(data);
  if (!top.success) throw new Error(currentT().errors.unrecognizedBackupFormat);
  const events: BackupEvent[] = [];
  let invalid = 0;
  for (const item of top.data.events) {
    const parsed = eventPayloadSchema.safeParse(item.payload);
    if (!parsed.success) {
      invalid += 1;
      continue;
    }
    events.push({ payload: parsed.data });
  }
  return { events, invalid, customCategories: top.data.customCategories };
}

// ---------------- CSV ----------------
/** Sel diawali = + - @ (rumus spreadsheet) diberi petik agar tidak dieksekusi saat dibuka di Excel/Sheets. */
export function csvCell(value: string | number) {
  let s = String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(events: { payload: EventPayload }[]) {
  const c = currentT().csv;
  const header = [
    c.name, c.date, c.endDate, c.venue, c.venueAddress, c.city, c.category, c.status, c.performer, c.stage,
    c.tickets, c.ticketTotal, c.accommodationTotal, c.refund, c.spendingTotal, c.cancelReason, c.note,
  ];
  const rows = events.map(({ payload: p }) => {
    const t = eventTotals(p);
    const { start, end } = eventDateRange(p);
    const performers = p.performers.map((x) => (isPerformerWatched(p, x) ? x.name : `${x.name} (${currentT().eventLabels.notWatched})`)).join('; ');
    const stages = p.festival ? p.festival.stages.map((s) => s.name).join('; ') : '';
    const tickets = p.tickets.map((x) => (x.period ? `${ticketCategoryLabel(x.name)} - ${purchasePeriodLabel(x.period)}` : ticketCategoryLabel(x.name))).join('; ');
    return [
      p.name, start, end === start ? '' : end, p.venue, p.venueAddress ?? '', p.city, categoryLabel(p.category), attendanceLabel(p.attendance),
      performers, stages, tickets, t.tickets, t.accommodation, t.refund, t.total, p.cancellation?.reason ?? '', p.description,
    ];
  });
  return '\uFEFF' + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
}

export function downloadFile(filename: string, content: string, mime: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
