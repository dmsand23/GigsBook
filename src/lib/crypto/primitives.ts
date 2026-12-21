// src/lib/crypto/primitives.ts
// Primitif enkripsi AES-256-GCM + base64url. Hanya berjalan di browser (Web Crypto).

const encoder = new TextEncoder();
const decoder = new TextDecoder();

import { currentT } from '@/lib/i18n/dictionaries';

export type CryptoErrorCode = 'BAD_KEY' | 'BAD_DATA' | 'WEAK_PASSPHRASE';

export class CryptoError extends Error {
  code: CryptoErrorCode;
  constructor(message: string, code: CryptoErrorCode) {
    super(message);
    this.name = 'CryptoError';
    this.code = code;
  }
}

export function randomBytes(length: number) {
  return crypto.getRandomValues(new Uint8Array(length));
}

export function toB64u(data: ArrayBuffer | Uint8Array): string {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromB64u(text: string) {
  const padded =
    text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4);
  let binary: string;
  try {
    binary = atob(padded);
  } catch {
    throw new CryptoError(currentT().errors.invalidDataFormat, 'BAD_DATA');
  }
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

/** AAD mengikat ciphertext ke pemilik dan barisnya, sehingga baris tidak bisa ditukar/dipindah. */
export const aad = {
  event: (userId: string, eventId: string) => `event:${userId}:${eventId}`,
  meta: (userId: string) => `meta:${userId}`,
  poster: (storagePath: string) => `poster:${storagePath}`,
};

export interface EncryptedPayload {
  ciphertext: string;
  iv: string;
}

export async function encryptJson(
  key: CryptoKey,
  value: unknown,
  aadText: string,
): Promise<EncryptedPayload> {
  const iv = randomBytes(12); // IV baru untuk setiap enkripsi
  const plaintext = encoder.encode(JSON.stringify(value));
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(aadText) },
    key,
    plaintext,
  );
  return { ciphertext: toB64u(ct), iv: toB64u(iv) };
}

/** Hasil belum divalidasi: selalu lewatkan ke skema zod sebelum dipakai. */
export async function decryptJson<T = unknown>(
  key: CryptoKey,
  payload: EncryptedPayload,
  aadText: string,
): Promise<T> {
  try {
    const pt = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromB64u(payload.iv), additionalData: encoder.encode(aadText) },
      key,
      fromB64u(payload.ciphertext),
    );
    return JSON.parse(decoder.decode(pt)) as T;
  } catch {
    throw new CryptoError(currentT().errors.decryptFailed, 'BAD_DATA');
  }
}

/** Untuk poster: keluaran = iv (12 byte) + ciphertext. */
export async function encryptBytes(key: CryptoKey, data: Uint8Array, aadText: string) {
  const iv = randomBytes(12);
  const ct = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: encoder.encode(aadText) },
      key,
      new Uint8Array(data),
    ),
  );
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv, 0);
  out.set(ct, iv.length);
  return out;
}

export async function decryptBytes(key: CryptoKey, data: Uint8Array, aadText: string) {
  if (data.length < 29) throw new CryptoError(currentT().errors.dataTooShort, 'BAD_DATA');
  try {
    const pt = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: new Uint8Array(data.subarray(0, 12)),
        additionalData: encoder.encode(aadText),
      },
      key,
      new Uint8Array(data.subarray(12)),
    );
    return new Uint8Array(pt);
  } catch {
    throw new CryptoError(currentT().errors.decryptFailed, 'BAD_DATA');
  }
}
