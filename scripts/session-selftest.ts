// scripts/session-selftest.ts  ->  npx tsx scripts/session-selftest.ts
// Menguji aturan kedaluwarsa sesi Vault 1 jam (logika murni; IndexedDB hanya ada di browser).
import assert from 'node:assert/strict';
import { evaluateStoredSession, VAULT_SESSION_TTL_MS } from '../src/lib/crypto/session-store';

async function main() {
  assert.equal(VAULT_SESSION_TTL_MS, 60 * 60 * 1000);
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const t0 = 1_800_000_000_000;
  const rec = { id: 'current', userId: 'u1', key, createdAt: t0, expiresAt: t0 + VAULT_SESSION_TTL_MS };

  const ok = (now: number, user = 'u1', r: unknown = rec) => evaluateStoredSession(r, user, now);

  assert.equal(ok(t0 + 1).ok, true, 'segera setelah unlock: berlaku');
  assert.equal(ok(t0 + 30 * 60 * 1000).ok, true, '30 menit: berlaku (refresh tidak minta passphrase)');
  assert.equal(ok(t0 + VAULT_SESSION_TTL_MS - 1).ok, true, '1 ms sebelum 1 jam: berlaku');
  const expired = ok(t0 + VAULT_SESSION_TTL_MS);
  assert.deepEqual(expired.ok === false && expired.reason, 'expired', 'tepat 1 jam: kedaluwarsa');
  assert.equal(ok(t0 + 2 * 60 * 60 * 1000).ok, false, '2 jam: kedaluwarsa');

  const other = ok(t0 + 1, 'u2');
  assert.deepEqual(other.ok === false && other.reason, 'other-user', 'akun lain tidak boleh memakai kunci');

  assert.equal(ok(t0, 'u1', null).ok, false, 'tanpa rekaman ditolak');
  assert.equal(ok(t0, 'u1', { ...rec, expiresAt: t0 + 10 * VAULT_SESSION_TTL_MS }).ok, false, 'expiresAt dimundurkan/diperpanjang paksa ditolak');
  assert.equal(ok(t0, 'u1', { ...rec, key: undefined }).ok, false, 'tanpa kunci ditolak');
  assert.equal(ok(t0, 'u1', { ...rec, createdAt: t0 + 24 * 60 * 60 * 1000, expiresAt: t0 + 24 * 60 * 60 * 1000 + 1000 }).ok, false, 'createdAt di masa depan ditolak');

  // Kunci yang disimpan tidak bisa diekspor (non-extractable) -> passphrase/byte kunci tidak bisa dicuri lewat JS.
  await assert.rejects(() => crypto.subtle.exportKey('raw', key));
  console.log('session-selftest: SEMUA LULUS');
}
main();
