// scripts/draft-selftest.ts  ->  npx tsx scripts/draft-selftest.ts
import assert from 'node:assert/strict';
import { buildPayload, draftFromPayload, draftTotals, emptyDraft } from '../src/lib/event-draft';
import {
  eventPayloadSchema, eventTotals, festivalDayLabel, formatEventDates, isPerformerWatched, performerKey, ticketTotals,
} from '../src/lib/schemas/event';
import type { EventRecord } from '../src/lib/data/events';
import { computeStatistics, performerIndex } from '../src/lib/stats';

const d = emptyDraft('2026-12-14');
d.name = 'Festival Musik A';
d.tickets = [
  { id: 't1', name: 'VIP', period: 'Presale 1', price: '150.000', total: '166.500' }, // pajak/biaya otomatis = 16.500
  { id: 't2', name: '', period: '', price: '', total: '' }, // baris kosong harus dibuang
];
d.performers = [
  { id: 'p1', name: 'band  a', watched: true, dayId: '', stageId: '' }, { id: 'p2', name: 'Band A', watched: true, dayId: '', stageId: '' },
  { id: 'p3', name: '  ', watched: true, dayId: '', stageId: '' }, { id: 'p4', name: 'Artist D', watched: false, dayId: '', stageId: '' },
];
d.rundown = [
  { id: 'r2', start: '20:00', end: '', title: 'Band A', note: '', dayId: '', stageId: '' },
  { id: 'r1', start: '18:30', end: '19:15', title: 'Artist D', note: 'opening', dayId: '', stageId: '' },
];
d.hasSetlist = true;
d.setlist = [{ id: 's1', title: 'Lagu 1', note: '' }, { id: 's2', title: '', note: '' }, { id: 's3', title: 'Lagu 2', note: 'encore' }];
d.hasAccommodation = true;
d.expenses = [{ id: 'x1', category: 'Parkir', amount: '15.000', note: '' }];

const canonical = new Map([[performerKey('Band A'), 'Band A']]);
const payload = eventPayloadSchema.parse(buildPayload(d, canonical));
assert.equal(payload.tickets.length, 1);
assert.deepEqual(payload.performers.map((p) => p.name), ['Band A', 'Artist D']); // dedup + ejaan kanonik
assert.deepEqual(payload.performers.map((p) => p.watched), [undefined, false]); // default ditonton tidak disimpan, tidak ditonton = false
assert.deepEqual(payload.rundown.map((r) => r.start), ['18:30', '20:00']);              // terurut waktu
assert.deepEqual(payload.setlist.map((s) => [s.order, s.title]), [[1, 'Lagu 1'], [2, 'Lagu 2']]);
// Total harga 166.500 (harga tiket 150.000 + pajak/biaya 16.500), jumlah selalu 1 ; + parkir 15.000
assert.deepEqual(ticketTotals(payload.tickets[0]), { taxAmount: 16500, unitTotal: 166500, lineTotal: 166500 });
assert.deepEqual(eventTotals(payload), { tickets: 166500, accommodation: 15000, gross: 181500, refund: 0, total: 181500 });
assert.deepEqual(draftTotals(d), { tickets: 166500, accommodation: 15000, gross: 181500, refund: 0, total: 181500 });

d.hasAccommodation = false; // checkbox mati: biaya tidak dihitung, tetapi data tidak hilang
const off = eventPayloadSchema.parse(buildPayload(d, canonical));
assert.equal(eventTotals(off).accommodation, 0);
assert.equal(off.expenses.length, 1);
assert.deepEqual(draftFromPayload(payload).tickets[0], { id: 't1', name: 'VIP', period: 'Presale 1', price: '150000', total: '166500' }); // round-trip edit

// Total kosong = tanpa pajak. Total lebih kecil dari harga tiket = ditolak.
d.tickets[0].total = '';
assert.equal(eventTotals(eventPayloadSchema.parse(buildPayload(d, canonical))).tickets, 150000);
d.tickets[0].total = '100.000';
assert.equal(eventPayloadSchema.safeParse(buildPayload(d, canonical)).success, false);
d.tickets[0].total = '166.500';

// Data lama (persen pajak + jumlah) tetap terbaca dan totalnya sama; saat diedit dilebur jadi satu baris.
const legacy = eventPayloadSchema.parse({ name: 'Lama', date: '2025-01-01', category: 'Konser', tickets: [{ id: 'l', name: 'Reg', priceBeforeTax: 100000, taxPercent: 10, quantity: 2 }] });
assert.equal(eventTotals(legacy).tickets, 220000);
assert.deepEqual(draftFromPayload(legacy).tickets[0], { id: 'l', name: 'Reg', period: '', price: '200000', total: '220000' });

// Alamat lokasi (hasil pencarian/manual): opsional, ikut tersimpan, dan data lama tanpa alamat tetap valid.
d.venueAddress = 'Jalan Basuki Rahmat, Tuban';
const withAddr = eventPayloadSchema.parse(buildPayload(d, canonical));
assert.equal(withAddr.venueAddress, 'Jalan Basuki Rahmat, Tuban');
assert.equal(draftFromPayload(withAddr).venueAddress, 'Jalan Basuki Rahmat, Tuban');
d.venueAddress = '   ';
assert.equal(eventPayloadSchema.parse(buildPayload(d, canonical)).venueAddress, undefined);
assert.equal(draftFromPayload(legacy).venueAddress, '');

d.rundown[0].start = ''; // jam kosong -> ditolak validasi
assert.equal(eventPayloadSchema.safeParse(buildPayload(d, canonical)).success, false);

// ---------- Periode pembelian + kategori tiket ----------
const pe = emptyDraft('2026-12-14');
pe.name = 'Gigs';
pe.tickets = [
  { id: 'a', name: 'Festival / GA', period: 'Early Bird', price: '300.000', total: '' },
  { id: 'b', name: 'VIP', period: 'Beli dari orang lain', price: '900.000', total: '' },
  { id: 'c', name: 'GA', period: '  ', price: '100.000', total: '' }, // periode kosong = tidak dicatat
];
const pp = eventPayloadSchema.parse(buildPayload(pe, new Map()));
assert.deepEqual(pp.tickets.map((t) => t.period), ['Early Bird', 'Beli dari orang lain', undefined]);
assert.equal(draftFromPayload(pp).tickets[1].period, 'Beli dari orang lain');
assert.equal(eventPayloadSchema.parse({ name: 'x', date: '2025-01-01', category: 'Konser', tickets: [{ id: 'o', name: 'Presale 1', priceBeforeTax: 1000 }] }).tickets[0].period, undefined); // data lama tanpa periode

// ---------- Mode festival (multi-hari + multi-stage) ----------
const fd = emptyDraft('2026-11-01');
fd.name = 'Festival Besar';
fd.festival = true;
fd.days = [
  { id: 'd2', date: '2026-11-08', label: '', attended: false }, // sengaja tidak urut; tidak hadir hari ke-2
  { id: 'd1', date: '2026-11-07', label: 'Day 1', attended: true },
  { id: 'd3', date: '2026-11-09', label: '', attended: true },
  { id: 'dx', date: '', label: '', attended: true },            // hari kosong dibuang
];
fd.stages = [{ id: 's1', name: 'Gudang Stage' }, { id: 's2', name: 'Hutan Stage' }, { id: 's3', name: '  ' }];
fd.performers = [
  { id: 'f1', name: 'Band X', watched: true, dayId: 'd1', stageId: 's1' },
  { id: 'f2', name: 'Band Y', watched: true, dayId: 'd2', stageId: 's2' }, // hari tidak dihadiri
  { id: 'f3', name: 'Band Z', watched: true, dayId: 'hilang', stageId: 's9' }, // rujukan rusak dibersihkan
];
fd.rundown = [
  { id: 'q3', start: '10:00', end: '', title: 'Band Z', note: '', dayId: 'd3', stageId: 's1' },
  { id: 'q2', start: '20:00', end: '', title: 'Band X', note: '', dayId: 'd1', stageId: 's1' },
  { id: 'q1', start: '16:00', end: '', title: 'Band Y', note: '', dayId: 'd1', stageId: 's2' },
];
const fp = eventPayloadSchema.parse(buildPayload(fd, new Map()));
assert.equal(fp.date, '2026-11-07');                                           // tanggal event = hari pertama
assert.deepEqual(fp.festival?.days.map((x) => x.id), ['d1', 'd2', 'd3']);
assert.deepEqual(fp.festival?.days.map((x) => x.attended), [undefined, false, undefined]);
assert.equal(fp.festival?.stages.length, 2);
assert.equal(festivalDayLabel(fp.festival!, 'd1'), 'Day 1');
assert.equal(festivalDayLabel(fp.festival!, 'd3'), 'Hari 3');
assert.deepEqual(fp.performers.map((x) => [x.dayId, x.stageId]), [['d1', 's1'], ['d2', 's2'], [undefined, undefined]]);
assert.deepEqual(fp.rundown.map((r) => r.id), ['q1', 'q2', 'q3']);              // urut hari lalu jam
assert.equal(formatEventDates(fp), '7\u20139 November 2026');
assert.equal(isPerformerWatched(fp, fp.performers[0]), true);
assert.equal(isPerformerWatched(fp, fp.performers[1]), false);                  // hari tidak dihadiri
const back = draftFromPayload(fp);
assert.equal(back.festival, true);
assert.deepEqual(back.days.map((x) => [x.id, x.attended]), [['d1', true], ['d2', false], ['d3', true]]);
assert.equal(eventPayloadSchema.parse(buildPayload(back, new Map())).rundown.length, 3);   // round-trip stabil
fd.days = fd.days.map((x) => ({ ...x, date: '' }));                              // festival tanpa tanggal ditolak
assert.equal(eventPayloadSchema.safeParse(buildPayload(fd, new Map())).success, false);
fd.festival = false;                                                             // mode dimatikan: data festival tidak ikut tersimpan
const nf = eventPayloadSchema.parse(buildPayload(fd, new Map()));
assert.equal(nf.festival, undefined);
assert.ok(nf.performers.every((x) => !x.dayId && !x.stageId));
assert.equal(formatEventDates(nf), '1 November 2026');

// Statistik: performer di hari tidak dihadiri tidak dihitung; event festival tetap satu event.
const rec = (id: string, payload: unknown): EventRecord => ({ id, createdAt: '2026-11-07', updatedAt: '2026-11-07', payload: eventPayloadSchema.parse(payload) });
const fev = rec('fest', fp);
const idx = performerIndex([fev]);
assert.deepEqual(idx.map((x) => x.name).sort(), ['Band X', 'Band Z']);
assert.equal(computeStatistics([fev], { year: '', month: '' }).totalEvents, 1);

// ---------- Event batal ----------
const cd = emptyDraft('2026-12-01');
cd.name = 'Konser Batal';
cd.tickets = [{ id: 'k', name: 'VIP', period: 'Presale 1', price: '500.000', total: '550.000' }];
cd.hasAccommodation = true;
cd.expenses = [{ id: 'h', category: 'Penginapan', amount: '300.000', note: '' }];
cd.attendance = 'cancelled';
cd.cancelReason = 'Dibatalkan penyelenggara';
cd.refundStatus = 'pending';
const pend = eventPayloadSchema.parse(buildPayload(cd, new Map()));
assert.equal(pend.cancellation?.reason, 'Dibatalkan penyelenggara');
assert.deepEqual(eventTotals(pend), { tickets: 550000, accommodation: 300000, gross: 850000, refund: 0, total: 850000 }); // menunggu refund = belum kembali
cd.refundStatus = 'full';
const full = eventPayloadSchema.parse(buildPayload(cd, new Map()));
assert.deepEqual(eventTotals(full), { tickets: 550000, accommodation: 300000, gross: 850000, refund: 550000, total: 300000 }); // tiket kembali, hotel hangus
assert.equal(draftTotals(cd).total, 300000);
cd.refundStatus = 'partial'; cd.refundAmount = '450.000';
const part = eventPayloadSchema.parse(buildPayload(cd, new Map()));
assert.equal(eventTotals(part).total, 400000);
assert.equal(draftFromPayload(part).refundAmount, '450000');
cd.refundAmount = '99.000.000';                                                   // refund tidak boleh melebihi yang dibayar
assert.equal(eventTotals(eventPayloadSchema.parse(buildPayload(cd, new Map()))).total, 0);
cd.attendance = 'attended';                                                       // pindah status: data batal tidak ikut tersimpan
const back2 = eventPayloadSchema.parse(buildPayload(cd, new Map()));
assert.equal(back2.cancellation, undefined);
assert.equal(eventTotals(back2).refund, 0);

// Event batal tidak dihitung sebagai "hadir", tetapi uang yang hangus tercatat terpisah.
const st = computeStatistics([rec('c1', full), rec('c2', pend), fev], { year: '', month: '' });
assert.equal(st.totalEvents, 1);
assert.deepEqual(st.cancelled, { count: 2, paid: 1700000, refunded: 550000, lost: 1150000 });
assert.deepEqual(st.ticketPeriods, []);                                         // event hadir (festival) tanpa tiket tercatat
assert.equal(computeStatistics([rec('p', pp)], { year: '', month: '' }).ticketPeriods.length, 3);
console.log('TES DRAFT LULUS');
