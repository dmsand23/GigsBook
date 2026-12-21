// src/lib/event-draft.ts
// Draft form (semua angka berupa string agar enak diketik) <-> payload event yang divalidasi.
import {
  performerKey, refundOf, sortedDays, ticketTotals, type Attendance, type EventPayload, type RefundStatus,
} from '@/lib/schemas/event';

export interface Draft {
  name: string; date: string; venue: string; venueAddress: string; city: string; category: string; description: string;
  attendance: Attendance;
  /** Event batal: alasan, status refund, dan nominal refund sebagian. */
  cancelReason: string; refundStatus: RefundStatus; refundAmount: string;
  /** Mode festival: beberapa hari & stage. */
  festival: boolean;
  days: { id: string; date: string; label: string; attended: boolean }[];
  stages: { id: string; name: string }[];
  /** name = kategori tiket (VIP, GA, ...); period = periode pembelian (Early Bird, OTS, ...). */
  tickets: { id: string; name: string; period: string; price: string; total: string }[];
  performers: { id: string; name: string; watched: boolean; dayId: string; stageId: string }[];
  rundown: { id: string; start: string; end: string; title: string; note: string; dayId: string; stageId: string }[];
  hasSetlist: boolean;
  setlist: { id: string; title: string; note: string }[];
  hasAccommodation: boolean;
  expenses: { id: string; category: string; amount: string; note: string }[];
}

export const uid = () => crypto.randomUUID();
export const parseRupiah = (s: string) => Number(s.replace(/\D/g, '')) || 0;
export const parseDecimal = (s: string) => {
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};

export const blankTicket = () => ({ id: uid(), name: '', period: '', price: '', total: '' });
export const blankPerformer = () => ({ id: uid(), name: '', watched: true, dayId: '', stageId: '' });
export const blankRundown = () => ({ id: uid(), start: '', end: '', title: '', note: '', dayId: '', stageId: '' });
export const blankDay = (date: string) => ({ id: uid(), date, label: '', attended: true });
export const blankStage = () => ({ id: uid(), name: '' });

/** Tanggal ISO + n hari (tanpa terpengaruh zona waktu). */
export function addDays(iso: string, n: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function emptyDraft(today: string): Draft {
  return {
    name: '', date: today, venue: '', venueAddress: '', city: '', category: 'Konser', description: '', attendance: 'attended',
    cancelReason: '', refundStatus: 'pending', refundAmount: '',
    festival: false, days: [], stages: [],
    tickets: [blankTicket()], performers: [], rundown: [], hasSetlist: false, setlist: [], hasAccommodation: false, expenses: [],
  };
}

/** Daftar di form selalu punya minimal satu baris (kosong dibuang saat disimpan). */
export function ensureOne<T>(rows: T[], blank: () => T): T[] {
  return rows.length ? rows : [blank()];
}

export function draftFromPayload(p: EventPayload): Draft {
  return {
    name: p.name, date: p.date, venue: p.venue, venueAddress: p.venueAddress ?? '', city: p.city, category: p.category,
    description: p.description, attendance: p.attendance,
    cancelReason: p.cancellation?.reason ?? '',
    refundStatus: p.cancellation?.refundStatus ?? 'pending',
    refundAmount: p.cancellation?.refundAmount ? String(p.cancellation.refundAmount) : '',
    festival: !!p.festival,
    days: p.festival ? sortedDays(p.festival).map((x) => ({ id: x.id, date: x.date, label: x.label ?? '', attended: x.attended !== false })) : [],
    stages: p.festival ? p.festival.stages.map((s) => ({ id: s.id, name: s.name })) : [],
    tickets: ensureOne(p.tickets.map((t) => {
      // Data lama dengan jumlah > 1 dilebur jadi satu baris agar total tetap sama.
      const qty = t.totalPaid === undefined ? (t.quantity ?? 1) : 1;
      return { id: t.id, name: t.name, period: t.period ?? '', price: String(t.priceBeforeTax * qty), total: String(ticketTotals(t).lineTotal) };
    }), blankTicket),
    performers: p.performers.map((x) => ({ id: x.id, name: x.name, watched: x.watched !== false, dayId: x.dayId ?? '', stageId: x.stageId ?? '' })),
    rundown: p.rundown.map((r) => ({ id: r.id, start: r.start, end: r.end ?? '', title: r.title, note: r.note ?? '', dayId: r.dayId ?? '', stageId: r.stageId ?? '' })),
    hasSetlist: p.hasSetlist,
    setlist: [...p.setlist].sort((a, b) => a.order - b.order).map((s) => ({ id: s.id, title: s.title, note: s.note ?? '' })),
    hasAccommodation: p.hasAccommodation,
    // Nama pengeluaran dari data lama dilebur ke catatan agar tidak hilang saat disimpan ulang.
    expenses: p.expenses.map((x) => {
      const legacy = x.name && x.name !== x.category ? x.name : '';
      return { id: x.id, category: x.category, amount: String(x.amount), note: [legacy, x.note].filter(Boolean).join(' - ') };
    }),
  };
}

/** Urutan rundown: per hari (mode festival) lalu jam mulai. */
export function sortRundown<T extends { start: string; dayId?: string }>(rows: T[], dayOrder: string[] = []) {
  const rank = (r: T) => (r.dayId ? dayOrder.indexOf(r.dayId) : -1);
  return [...rows].sort((a, b) => rank(a) - rank(b) || a.start.localeCompare(b.start));
}

/** Hari festival yang sah (berisi tanggal), terurut menurut tanggal. */
function validDays(d: Draft) {
  return d.days.filter((x) => x.date.trim()).sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Baris kosong dibuang. Setlist/akomodasi yang disembunyikan (checkbox mati) TETAP disimpan
 * agar tidak hilang diam-diam; perhitungan biaya mengabaikannya selama checkbox mati.
 * Data festival hanya disimpan bila mode festival menyala (hari/stage yang dilepas ikut membersihkan rujukannya).
 * `canonical` memetakan performerKey -> ejaan yang sudah pernah dipakai (identitas konsisten).
 */
export function buildPayload(d: Draft, canonical: Map<string, string>) {
  const days = d.festival ? validDays(d) : [];
  const stages = d.festival ? d.stages.filter((s) => s.name.trim()) : [];
  const dayIds = new Set(days.map((x) => x.id));
  const stageIds = new Set(stages.map((s) => s.id));
  const where = (x: { dayId: string; stageId: string }) => ({
    dayId: d.festival && dayIds.has(x.dayId) ? x.dayId : undefined,
    stageId: d.festival && stageIds.has(x.stageId) ? x.stageId : undefined,
  });

  const seen = new Set<string>();
  const performers: { id: string; name: string; watched?: boolean; dayId?: string; stageId?: string }[] = [];
  for (const p of d.performers) {
    const name = p.name.trim();
    if (!name) continue;
    const key = performerKey(name);
    if (seen.has(key)) continue;
    seen.add(key);
    performers.push({ id: p.id, name: canonical.get(key) ?? name, watched: p.watched ? undefined : false, ...where(p) });
  }

  return {
    name: d.name,
    // Mode festival: tanggal event = hari pertama.
    date: d.festival && days.length ? days[0].date : d.date,
    venue: d.venue, venueAddress: d.venueAddress.trim() || undefined, city: d.city, category: d.category,
    description: d.description, attendance: d.attendance,
    cancellation: d.attendance === 'cancelled'
      ? { reason: d.cancelReason.trim() || undefined, refundStatus: d.refundStatus, refundAmount: d.refundStatus === 'partial' ? parseRupiah(d.refundAmount) : 0 }
      : undefined,
    festival: d.festival
      ? {
        days: days.map((x) => ({ id: x.id, date: x.date, label: x.label.trim() || undefined, attended: x.attended ? undefined : false })),
        stages: stages.map((s) => ({ id: s.id, name: s.name.trim() })),
      }
      : undefined,
    tickets: d.tickets
      .filter((t) => t.name.trim() || t.price.trim() || t.total.trim())
      .map((t) => {
        const price = parseRupiah(t.price);
        // Total kosong = tanpa pajak/biaya (total = harga tiket).
        return { id: t.id, name: t.name, period: t.period.trim() || undefined, priceBeforeTax: price, totalPaid: t.total.trim() ? parseRupiah(t.total) : price };
      }),
    performers,
    rundown: sortRundown(
      d.rundown
        .filter((r) => r.title.trim() || r.start.trim())
        .map((r) => ({ id: r.id, start: r.start, end: r.end || undefined, title: r.title, note: r.note.trim() || undefined, ...where(r) })),
      days.map((x) => x.id),
    ),
    hasSetlist: d.hasSetlist,
    setlist: d.setlist
      .filter((s) => s.title.trim())
      .map((s, i) => ({ id: s.id, order: i + 1, title: s.title, note: s.note.trim() || undefined })),
    hasAccommodation: d.hasAccommodation,
    expenses: d.expenses
      .filter((x) => x.amount.trim() || x.note.trim())
      .map((x) => ({ id: x.id, category: x.category, amount: parseRupiah(x.amount), note: x.note.trim() || undefined })),
  };
}

/** Ringkasan biaya langsung dari draft (untuk bar total yang selalu mutakhir saat mengetik). */
export function draftTotals(d: Draft) {
  const tickets = d.tickets.reduce((sum, t) => {
    const price = parseRupiah(t.price);
    return sum + ticketTotals({ priceBeforeTax: price, totalPaid: t.total.trim() ? parseRupiah(t.total) : price }).lineTotal;
  }, 0);
  const accommodation = d.hasAccommodation ? d.expenses.reduce((sum, x) => sum + parseRupiah(x.amount), 0) : 0;
  const gross = tickets + accommodation;
  const refund = refundOf(
    { attendance: d.attendance, cancellation: { refundStatus: d.refundStatus, refundAmount: parseRupiah(d.refundAmount) } },
    tickets, gross,
  );
  return { tickets, accommodation, gross, refund, total: gross - refund };
}
