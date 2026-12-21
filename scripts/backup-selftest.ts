// scripts/backup-selftest.ts  ->  npx tsx scripts/backup-selftest.ts
import assert from 'node:assert/strict';
import { buildBackup, csvCell, decryptBackup, encryptBackup, parseBackupText, toCsv, validateBackup } from '../src/lib/backup';
import { eventPayloadSchema } from '../src/lib/schemas/event';
import type { EventRecord } from '../src/lib/data/events';
import { computePerformers, computeStatistics } from '../src/lib/stats';

const mk = (id: string, date: string, category: string, performers: string[], tickets = 100000, extra: Partial<Record<string, unknown>> = {}): EventRecord => ({
  id, createdAt: date, updatedAt: date,
  payload: eventPayloadSchema.parse({
    name: `Event ${id}`, date, category,
    tickets: [{ id: 't', name: 'Reg', priceBeforeTax: tickets, taxPercent: 10 }], // format lama (persen) tetap terbaca
    performers: performers.map((n, i) => ({ id: `${id}${i}`, name: n })),
    hasAccommodation: true, expenses: [{ id: 'x', name: 'Parkir', category: 'Parkir', amount: 10000 }],
    ...extra,
  }),
});

(async () => {
  // ---------- statistik ----------
  const events = [
    mk('1', '2025-03-10', 'Konser', ['Band A', 'Band B']),
    mk('2', '2026-01-05', 'Gigs', ['band  a']),
    mk('3', '2026-01-20', 'Gigs', ['Band A', 'Band C']),
    mk('4', '2026-06-02', 'Festival', ['Band A'], 200000),
    mk('5', '2026-07-02', 'Festival', ['Band Z'], 100000, { attendance: 'planned' }), // tidak dihitung
  ];
  const all = computeStatistics(events, { year: '', month: '' });
  assert.equal(all.totalEvents, 4);
  assert.equal(all.performers[0].count, 4);                               // Band A (ejaan berbeda = satu identitas)
  assert.equal(all.totalSpent, 4 * 10000 + 110000 * 3 + 220000);          // tiket+pajak 10% + parkir
  const y26 = computeStatistics(events, { year: '2026', month: '' });
  assert.equal(y26.totalEvents, 3);
  assert.equal(y26.periodSeries.length, 12);
  assert.equal(y26.periodSeries[0].value, 2 * 120000);                    // Jan: 2 event
  assert.equal(computeStatistics(events, { year: '2026', month: '1' }).totalEvents, 2);
  assert.equal(all.extras.activeMonth?.label, 'Januari 2026');
  assert.equal(all.extras.activeYear?.label, '2026');
  // edit: hapus Band A dari event 4 -> hitungan turun otomatis
  const edited = events.map((e) => (e.id === '4' ? mk('4', '2026-06-02', 'Festival', [], 200000) : e));
  assert.equal(computePerformers(edited)[0].count, 3);

  // ---------- backup terenkripsi ----------
  const plain = buildBackup(events.map((e) => ({ payload: e.payload })), ['Kustom']);
  const file = await encryptBackup(plain, 'password-backup-123');
  assert.ok(!JSON.stringify(file).includes('Event 1'));                   // isi tidak terbaca
  const reparsed = parseBackupText(JSON.stringify(file));
  assert.equal(reparsed.kind, 'encrypted');
  if (reparsed.kind !== 'encrypted') throw new Error();
  const back = validateBackup(await decryptBackup(reparsed.file, 'password-backup-123'));
  assert.equal(back.events.length, 5);
  assert.equal(back.invalid, 0);
  assert.deepEqual(back.customCategories, ['Kustom']);
  await assert.rejects(() => decryptBackup(reparsed.file, 'password-salah-12345'), /salah/);
  await assert.rejects(() => decryptBackup({ ...reparsed.file, kdf: { ...reparsed.file.kdf, iterations: 1000 } }, 'password-backup-123'));
  await assert.rejects(() => encryptBackup(plain, 'pendek'));

  // plain JSON + event rusak dilewati
  const broken = { ...plain, events: [...plain.events, { payload: { name: '' } }] };
  assert.equal(validateBackup(broken).invalid, 1);
  const oldWithPoster = { ...plain, events: plain.events.map((e) => ({ ...e, poster: 'AAAA' })) };
  assert.equal(validateBackup(oldWithPoster).events.length, 5);          // backup lama (ada poster) tetap bisa diimpor
  assert.throws(() => parseBackupText('{"app":"lain"}'));
  assert.throws(() => parseBackupText('bukan json'));

  // ---------- CSV ----------
  assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);       // anti formula injection
  assert.equal(csvCell('a,b'), '"a,b"');
  const csv = toCsv([{ payload: eventPayloadSchema.parse({ name: '=cmd', date: '2026-01-01', category: 'Konser' }) }]);
  assert.ok(csv.includes("'=cmd"));
  console.log('TES BACKUP & STATISTIK LULUS');
})();
