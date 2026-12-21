// src/lib/crypto/session-store.ts
// Sesi Vault yang bertahan 1 jam (refresh halaman / browser ditutup lalu dibuka lagi).
//
// Apa yang disimpan: kunci data (DEK) berupa objek CryptoKey NON-EXTRACTABLE di IndexedDB, bersama userId dan
// waktu kedaluwarsa. Passphrase TIDAK pernah disimpan. Karena non-extractable, byte kunci tidak bisa dibaca
// oleh JavaScript (kunci hanya bisa dipakai untuk enkripsi/dekripsi di browser ini), dan tidak ada teks rahasia
// di localStorage/sessionStorage.
//
// Catatan arsitektur: Vault bersifat zero-knowledge. Server (Supabase) tidak pernah menerima passphrase maupun
// DEK, jadi server tidak mungkin memvalidasi masa berlaku sesi Vault. Kedaluwarsa dipaksa di klien:
// (1) saat dimuat, rekaman yang lewat waktu dihapus dan diabaikan; (2) selama halaman terbuka, timer mengunci
// ulang tepat saat kedaluwarsa. Akses ke data tetap butuh sesi login Supabase yang divalidasi server + RLS.

import { currentT } from '@/lib/i18n/dictionaries';

export const VAULT_SESSION_TTL_MS = 60 * 60 * 1000; // 1 jam = 60 menit

const DB_NAME = 'gigsbook-vault';
const STORE = 'session';
const RECORD_ID = 'current';

export interface StoredVaultSession {
  id: typeof RECORD_ID;
  userId: string;
  key: CryptoKey;
  createdAt: number;
  expiresAt: number;
}

/** Murni (tanpa IndexedDB) agar bisa diuji: apakah rekaman ini masih boleh dipakai oleh `userId` pada waktu `now`? */
export function evaluateStoredSession(
  rec: unknown,
  userId: string,
  now: number,
  ttl: number = VAULT_SESSION_TTL_MS,
): { ok: true; session: StoredVaultSession } | { ok: false; reason: 'missing' | 'invalid' | 'other-user' | 'expired' } {
  if (!rec || typeof rec !== 'object') return { ok: false, reason: 'missing' };
  const r = rec as Partial<StoredVaultSession>;
  if (
    typeof r.userId !== 'string' || typeof r.createdAt !== 'number' || typeof r.expiresAt !== 'number' ||
    !r.key || !Number.isFinite(r.createdAt) || !Number.isFinite(r.expiresAt)
  ) return { ok: false, reason: 'invalid' };
  // Jangan percaya `expiresAt` yang lebih jauh dari TTL (rekaman diubah) atau createdAt di masa depan.
  if (r.expiresAt - r.createdAt > ttl || r.createdAt > now + 60_000) return { ok: false, reason: 'invalid' };
  if (r.userId !== userId) return { ok: false, reason: 'other-user' };
  if (now >= r.expiresAt) return { ok: false, reason: 'expired' };
  return { ok: true, session: r as StoredVaultSession };
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error(currentT().errors.indexedDbUnavailable));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error(currentT().errors.indexedDbOpenFailed));
    req.onblocked = () => reject(new Error(currentT().errors.indexedDbBlocked));
  });
}

async function tx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = run(t.objectStore(STORE));
      let result: T;
      req.onsuccess = () => { result = req.result; };
      req.onerror = () => reject(req.error);
      t.oncomplete = () => resolve(result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error ?? new Error(currentT().errors.transactionCancelled));
    });
  } finally {
    db.close();
  }
}

/** Simpan sesi setelah passphrase terbukti benar. Mengembalikan waktu kedaluwarsa (ms epoch); bila penyimpanan
 *  browser tidak tersedia (mis. mode privat tertentu), sesi tetap berlaku di memori selama 1 jam tanpa bertahan saat refresh. */
export async function saveVaultSession(userId: string, key: CryptoKey, now = Date.now()): Promise<number> {
  const expiresAt = now + VAULT_SESSION_TTL_MS;
  const rec: StoredVaultSession = { id: RECORD_ID, userId, key, createdAt: now, expiresAt };
  try {
    await tx('readwrite', (s) => s.put(rec));
  } catch {
    /* penyimpanan tidak tersedia: lanjut hanya di memori */
  }
  return expiresAt;
}

/** Muat sesi yang masih berlaku untuk `userId`. Rekaman kedaluwarsa/tidak valid/milik akun lain DIHAPUS. */
export async function loadVaultSession(userId: string, now = Date.now()): Promise<StoredVaultSession | null> {
  let rec: unknown;
  try {
    rec = await tx('readonly', (s) => s.get(RECORD_ID));
  } catch {
    return null;
  }
  const verdict = evaluateStoredSession(rec, userId, now);
  if (verdict.ok) return verdict.session;
  if (verdict.reason !== 'missing') await clearVaultSession();
  return null;
}

export async function clearVaultSession(): Promise<void> {
  try {
    await tx('readwrite', (s) => s.delete(RECORD_ID));
  } catch {
    /* tidak ada yang perlu dihapus / penyimpanan tidak tersedia */
  }
}

// --- Sinkron antar tab: mengunci di satu tab mengunci semua tab ---
const CHANNEL = 'gigsbook-vault';
export function broadcastVaultLock() {
  try {
    const ch = new BroadcastChannel(CHANNEL);
    ch.postMessage({ type: 'lock' });
    ch.close();
  } catch { /* BroadcastChannel tidak tersedia */ }
}
export function onVaultLockBroadcast(handler: () => void): () => void {
  try {
    const ch = new BroadcastChannel(CHANNEL);
    ch.onmessage = (e) => { if (e.data?.type === 'lock') handler(); };
    return () => ch.close();
  } catch {
    return () => {};
  }
}
