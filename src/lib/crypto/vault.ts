// src/lib/crypto/vault.ts
// Manajemen kunci: passphrase -> PBKDF2 -> KEK -> membungkus DEK (kunci data AES-256).
// Login Supabase (password) dan Vault (passphrase) sengaja terpisah.
// DEK yang dipakai sehari-hari bersifat non-extractable dan hanya hidup di memori.

import { CryptoError, fromB64u, randomBytes, toB64u } from './primitives';
import { currentT, fill } from '@/lib/i18n/dictionaries';

export const KDF_ITERATIONS = 600_000;
export const MIN_PASSPHRASE_LENGTH = 12;

const encoder = new TextEncoder();

export interface VaultRecord {
  kdf_salt: string;
  kdf_iterations: number;
  wrapped_dek: string;
  wrapped_dek_recovery: string;
}

export interface VaultCreated {
  record: VaultRecord;
  dek: CryptoKey;
  /** Tampilkan SEKALI ke pengguna. Tidak disimpan di mana pun. */
  recoveryKey: string;
}

function assertPassphrase(passphrase: string) {
  if (passphrase.normalize('NFKC').length < MIN_PASSPHRASE_LENGTH) {
    throw new CryptoError(
      fill(currentT().errors.weakPassphrase, { min: MIN_PASSPHRASE_LENGTH }),
      'WEAK_PASSPHRASE',
    );
  }
}

function assertIterations(iterations: number) {
  // Cegah server (atau penyerang) menurunkan biaya brute-force.
  if (!Number.isInteger(iterations) || iterations < KDF_ITERATIONS || iterations > 10_000_000) {
    throw new CryptoError(currentT().errors.invalidKdf, 'BAD_DATA');
  }
}

async function deriveKek(passphrase: string, salt: Uint8Array, iterations: number) {
  const material = await crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase.normalize('NFKC')),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: new Uint8Array(salt), iterations },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['wrapKey', 'unwrapKey'],
  );
}

// ---------- Recovery Key: 256 bit acak, ditulis sebagai 64 hex (8 grup) ----------
function generateRecoveryKey() {
  const hex = Array.from(randomBytes(32), (b) => b.toString(16).padStart(2, '0')).join('');
  return hex.match(/.{8}/g)!.join('-');
}

async function recoveryKek(recoveryKey: string) {
  const hex = recoveryKey.replace(/[\s-]/g, '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(hex)) {
    throw new CryptoError(currentT().errors.invalidRecoveryKeyFormat, 'BAD_DATA');
  }
  const raw = new Uint8Array(32);
  for (let i = 0; i < 32; i++) raw[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['wrapKey', 'unwrapKey']);
}

// ---------- Bungkus / buka DEK ----------
async function wrap(dek: CryptoKey, kek: CryptoKey) {
  const iv = randomBytes(12);
  const ct = await crypto.subtle.wrapKey('raw', dek, kek, { name: 'AES-GCM', iv });
  return `${toB64u(iv)}.${toB64u(ct)}`;
}

async function unwrap(wrapped: string, kek: CryptoKey, extractable: boolean) {
  const [ivPart, ctPart] = wrapped.split('.');
  if (!ivPart || !ctPart) throw new CryptoError(currentT().errors.invalidKeyData, 'BAD_DATA');
  try {
    return await crypto.subtle.unwrapKey(
      'raw',
      fromB64u(ctPart),
      kek,
      { name: 'AES-GCM', iv: fromB64u(ivPart) },
      { name: 'AES-GCM', length: 256 },
      extractable,
      ['encrypt', 'decrypt'],
    );
  } catch {
    throw new CryptoError(currentT().errors.wrongPassphraseOrRecovery, 'BAD_KEY');
  }
}

async function passphraseKek(record: VaultRecord, passphrase: string) {
  assertIterations(record.kdf_iterations);
  return deriveKek(passphrase, fromB64u(record.kdf_salt), record.kdf_iterations);
}

// ---------- API publik ----------

/** Dipanggil saat pendaftaran. Hasil `record` disimpan ke tabel profiles. */
export async function createVault(passphrase: string): Promise<VaultCreated> {
  assertPassphrase(passphrase);
  const salt = randomBytes(16);
  const recoveryKey = generateRecoveryKey();
  const setupDek = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, [
    'encrypt',
    'decrypt',
  ]);
  const kek = await deriveKek(passphrase, salt, KDF_ITERATIONS);
  const rkek = await recoveryKek(recoveryKey);
  const record: VaultRecord = {
    kdf_salt: toB64u(salt),
    kdf_iterations: KDF_ITERATIONS,
    wrapped_dek: await wrap(setupDek, kek),
    wrapped_dek_recovery: await wrap(setupDek, rkek),
  };
  const dek = await unwrap(record.wrapped_dek, kek, false); // salinan non-extractable
  return { record, dek, recoveryKey };
}

export async function unlockWithPassphrase(record: VaultRecord, passphrase: string) {
  return unwrap(record.wrapped_dek, await passphraseKek(record, passphrase), false);
}

export async function unlockWithRecoveryKey(record: VaultRecord, recoveryKey: string) {
  return unwrap(record.wrapped_dek_recovery, await recoveryKek(recoveryKey), false);
}

/** Ganti passphrase (butuh passphrase lama). Data event TIDAK perlu dienkripsi ulang. */
export async function changePassphrase(
  record: VaultRecord,
  currentPassphrase: string,
  newPassphrase: string,
): Promise<VaultRecord> {
  assertPassphrase(newPassphrase);
  const dek = await unwrap(record.wrapped_dek, await passphraseKek(record, currentPassphrase), true);
  return rewrapPassphrase(record, dek, newPassphrase);
}

/** Lupa passphrase tetapi punya Recovery Key: atur passphrase baru. */
export async function resetPassphraseWithRecoveryKey(
  record: VaultRecord,
  recoveryKey: string,
  newPassphrase: string,
): Promise<VaultRecord> {
  assertPassphrase(newPassphrase);
  const dek = await unwrap(record.wrapped_dek_recovery, await recoveryKek(recoveryKey), true);
  return rewrapPassphrase(record, dek, newPassphrase);
}

/** Buat Recovery Key baru (yang lama tidak berlaku lagi). Butuh passphrase. */
export async function regenerateRecoveryKey(
  record: VaultRecord,
  passphrase: string,
): Promise<{ record: VaultRecord; recoveryKey: string }> {
  const dek = await unwrap(record.wrapped_dek, await passphraseKek(record, passphrase), true);
  const recoveryKey = generateRecoveryKey();
  return {
    record: { ...record, wrapped_dek_recovery: await wrap(dek, await recoveryKek(recoveryKey)) },
    recoveryKey,
  };
}

async function rewrapPassphrase(record: VaultRecord, dek: CryptoKey, newPassphrase: string) {
  const salt = randomBytes(16);
  const kek = await deriveKek(newPassphrase, salt, KDF_ITERATIONS);
  return {
    ...record,
    kdf_salt: toB64u(salt),
    kdf_iterations: KDF_ITERATIONS,
    wrapped_dek: await wrap(dek, kek),
  };
}
