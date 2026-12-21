// scripts/crypto-selftest.ts  ->  npx tsx scripts/crypto-selftest.ts
import assert from 'node:assert/strict';
import { aad, decryptBytes, decryptJson, encryptBytes, encryptJson, CryptoError } from '../src/lib/crypto/primitives';
import {
  changePassphrase, createVault, regenerateRecoveryKey, resetPassphraseWithRecoveryKey,
  unlockWithPassphrase, unlockWithRecoveryKey,
} from '../src/lib/crypto/vault';
import { eventPayloadSchema, eventTotals, performerKey } from '../src/lib/schemas/event';

async function rejects(fn: () => Promise<unknown>, code: string) {
  try { await fn(); } catch (e) { assert.equal((e as CryptoError).code, code); return; }
  assert.fail('seharusnya gagal dengan ' + code);
}

(async () => {
  const user = 'user-1', evId = 'evt-1';
  const event = eventPayloadSchema.parse({
    name: 'Festival Musik A', date: '2026-12-14', category: 'Festival',
    tickets: [{ id: 't1', name: 'Presale 1', priceBeforeTax: 100000, taxPercent: 10, quantity: 2 }],
    performers: [{ id: 'p1', name: 'Band A' }],
    hasAccommodation: true,
    expenses: [{ id: 'x1', name: 'Parkir', category: 'Parkir', amount: 15000 }],
  });
  assert.deepEqual(eventTotals(event), { tickets: 220000, accommodation: 15000, gross: 235000, refund: 0, total: 235000 });
  assert.equal(performerKey('  band   A '), performerKey('Band A'));

  const { record, dek, recoveryKey } = await createVault('passphrase-uji-12345');
  const enc = await encryptJson(dek, event, aad.event(user, evId));
  assert.ok(!enc.ciphertext.includes('Festival'));

  const dek2 = await unlockWithPassphrase(record, 'passphrase-uji-12345');
  assert.deepEqual(await decryptJson(dek2, enc, aad.event(user, evId)), event);
  await rejects(() => unlockWithPassphrase(record, 'passphrase-salah-1234'), 'BAD_KEY');
  await rejects(() => decryptJson(dek2, enc, aad.event(user, 'evt-2')), 'BAD_DATA');          // AAD beda
  await rejects(() => decryptJson(dek2, { ...enc, ciphertext: 'A' + enc.ciphertext.slice(1) }, aad.event(user, evId)), 'BAD_DATA'); // dirusak
  await assert.rejects(() => crypto.subtle.exportKey('raw', dek2));                           // non-extractable
  await rejects(() => unlockWithPassphrase({ ...record, kdf_iterations: 1000 }, 'passphrase-uji-12345'), 'BAD_DATA'); // downgrade
  await rejects(() => createVault('pendek'), 'WEAK_PASSPHRASE');

  const viaRecovery = await unlockWithRecoveryKey(record, recoveryKey.toUpperCase());
  assert.deepEqual(await decryptJson(viaRecovery, enc, aad.event(user, evId)), event);

  const r2 = await resetPassphraseWithRecoveryKey(record, recoveryKey, 'passphrase-baru-67890');
  await rejects(() => unlockWithPassphrase(r2, 'passphrase-uji-12345'), 'BAD_KEY');
  const dek3 = await unlockWithPassphrase(r2, 'passphrase-baru-67890');
  assert.deepEqual(await decryptJson(dek3, enc, aad.event(user, evId)), event);                // data lama tetap terbaca

  const r3 = await changePassphrase(r2, 'passphrase-baru-67890', 'passphrase-ketiga-111');
  await unlockWithPassphrase(r3, 'passphrase-ketiga-111');
  const regen = await regenerateRecoveryKey(r3, 'passphrase-ketiga-111');
  await rejects(() => unlockWithRecoveryKey(regen.record, recoveryKey), 'BAD_KEY');            // recovery lama mati
  await unlockWithRecoveryKey(regen.record, regen.recoveryKey);

  const poster = new Uint8Array(1000).map((_, i) => i % 251);
  const path = `${user}/${evId}/abc.bin`;
  const encPoster = await encryptBytes(dek, poster, aad.poster(path));
  assert.deepEqual(await decryptBytes(dek3, encPoster, aad.poster(path)), poster);
  await rejects(() => decryptBytes(dek3, encPoster, aad.poster('lain/path.bin')), 'BAD_DATA');

  assert.throws(() => eventPayloadSchema.parse({ ...event, date: '2026-13-45' }));
  assert.throws(() => eventPayloadSchema.parse({ ...event, tickets: [{ id: 't', name: 'x', priceBeforeTax: -1, taxPercent: 10 }] }));
  console.log('SEMUA TES LULUS');
})();
