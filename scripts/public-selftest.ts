// scripts/public-selftest.ts  ->  npx tsx scripts/public-selftest.ts
// Menguji aturan username dan bahwa salinan publik event TIDAK memuat biaya/tiket/catatan.
import assert from 'node:assert/strict';
import { buildPublicSnapshot, normalizeUsername, validateUsername } from '../src/lib/public-profile';
import { eventPayloadSchema } from '../src/lib/schemas/event';

// --- username ---
assert.equal(normalizeUsername('  @Budi_Gigs '), 'budi_gigs');
assert.equal(validateUsername('budi_gigs'), null);
assert.match(validateUsername('ab')!, /minimal 3/);
assert.match(validateUsername('a'.repeat(25))!, /maksimal 24/);
assert.ok(validateUsername('budi.gigs'));   // titik tidak boleh
assert.ok(validateUsername('budi gigs'));   // spasi tidak boleh
assert.ok(validateUsername('budi-gigs'));   // strip tidak boleh
assert.ok(validateUsername('admin'));       // dicadangkan
assert.ok(validateUsername('settings'));

// --- snapshot ---
const base = eventPayloadSchema.parse({
  name: 'Rock Fest', date: '2026-03-10', venue: 'GOR Utama', city: 'Bojonegoro', category: 'Festival',
  description: 'catatan pribadi RAHASIA', venueAddress: 'Jl. Rahasia 1',
  tickets: [{ id: 't1', name: 'VIP', priceBeforeTax: 500000, totalPaid: 550000 }],
  hasAccommodation: true, expenses: [{ id: 'x1', category: 'Penginapan', amount: 750000, note: 'hotel' }],
  performers: [
    { id: 'p1', name: 'Band A' }, { id: 'p2', name: 'band  a' }, { id: 'p3', name: 'Band B', watched: false }, { id: 'p4', name: 'Band C', watched: true },
  ],
  rundown: [{ id: 'r1', start: '19:00', title: 'Opening' }], hasSetlist: true, setlist: [{ id: 's1', order: 1, title: 'Lagu rahasia' }],
});
const s = buildPublicSnapshot(base)!;
assert.deepEqual(Object.keys(s).sort(), ['category', 'city', 'date_end', 'date_start', 'name', 'performers', 'venue']);
assert.deepEqual(s.performers, ['Band A', 'Band C'], 'dedupe + hanya yang ditonton');
assert.equal(s.date_start, '2026-03-10');
const json = JSON.stringify(s);
for (const secret of ['RAHASIA', 'Rahasia', '500000', '550000', '750000', 'hotel', 'Opening', 'VIP', 'Penginapan']) {
  assert.ok(!json.includes(secret), `salinan publik tidak boleh memuat "${secret}"`);
}

// bukan "hadir" -> tidak boleh dibagikan
for (const attendance of ['planned', 'skipped', 'cancelled'] as const) {
  assert.equal(buildPublicSnapshot({ ...base, attendance }), null, attendance);
}

// festival: hanya hari yang dihadiri; performer di hari tak hadir tidak ikut
const fest = eventPayloadSchema.parse({
  ...base,
  festival: { days: [
    { id: 'd1', date: '2026-05-01', attended: false }, { id: 'd2', date: '2026-05-02' }, { id: 'd3', date: '2026-05-03' },
  ], stages: [] },
  performers: [{ id: 'p1', name: 'Hari 1 Band', dayId: 'd1' }, { id: 'p2', name: 'Hari 2 Band', dayId: 'd2' }],
});
const f = buildPublicSnapshot(fest)!;
assert.equal(f.date_start, '2026-05-02');
assert.equal(f.date_end, '2026-05-03');
assert.deepEqual(f.performers, ['Hari 2 Band']);
const none = eventPayloadSchema.parse({ ...fest, festival: { days: [{ id: 'd1', date: '2026-05-01', attended: false }], stages: [] } });
assert.equal(buildPublicSnapshot(none), null, 'festival tanpa hari yang dihadiri');

console.log('public-selftest: SEMUA LULUS');
