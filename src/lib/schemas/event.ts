// src/lib/schemas/event.ts
// Bentuk data di DALAM blob terenkripsi + validasi (dijalankan di klien setelah dekripsi
// dan sebelum enkripsi). Perlu: npm i zod
import { z } from 'zod';
import { DICTIONARIES, currentLanguage, currentT, fill, localeOf, type Language } from '@/lib/i18n/dictionaries';

// Nilai kategori/periode di bawah adalah NILAI DATA yang tersimpan di payload terenkripsi
// (bahasa Indonesia, agar data lama tetap cocok). Teks tampilannya diterjemahkan lewat
// categoryLabel()/expenseCategoryLabel()/purchasePeriodLabel() dari kamus bahasa website.
export const DEFAULT_CATEGORIES = [
  'Konser', 'Festival', 'Gigs', 'Showcase', 'Mini Concert', 'Tour', 'Event Kampus', 'Lainnya',
] as const;

export const EXPENSE_CATEGORIES = [
  'Transportasi', 'Bensin', 'Parkir', 'Tol', 'Penginapan', 'Makan dan minum', 'Merchandise',
  'Biaya lainnya',
] as const;

/** Periode pembelian tiket (tahap penjualan / kapan & dari mana tiket didapat). */
export const PURCHASE_PERIODS = [
  'Early Bird', 'Presale 1', 'Presale 2', 'Presale 3', 'General', 'Reguler', 'OTS (On The Spot)', 'Beli dari orang lain', 'Gratis', 'Undangan',
] as const;
export const RESALE_PERIOD = 'Beli dari orang lain';

export const REFUND_STATUSES = ['pending', 'none', 'partial', 'full'] as const;

const id = z.string().min(1).max(64);
const text = (max: number) => z.string().trim().max(max);
const rupiah = z.number().int().min(0).max(1_000_000_000);
const clock = z.string().refine((v) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v), () => ({ message: currentT().errors.invalidTimeFormat }));
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => !Number.isNaN(Date.parse(v)), () => ({ message: currentT().errors.invalidDate }));

// Satu tiket = satu lembar (jumlah selalu 1). `totalPaid` adalah total final yang dibayar;
// pajak/biaya layanan = totalPaid - priceBeforeTax (diturunkan, tidak disimpan).
// `taxPercent` dan `quantity` hanya dibaca dari data lama (sebelum ada `totalPaid`).
// `name` = KATEGORI tiket (VIP, Festival, 3 Day Pass, ...); `period` = PERIODE pembelian (Early Bird, OTS, ...).
export const ticketSchema = z
  .object({
    id,
    name: text(60).min(1),
    /** Periode pembelian: Early Bird, Presale, OTS, Beli dari orang lain, dst. Kosong pada data lama. */
    period: text(40).optional(),
    /** Harga tiket (sebelum pajak/biaya layanan). */
    priceBeforeTax: rupiah,
    /** Total harga final yang dibayar. */
    totalPaid: rupiah.optional(),
    taxPercent: z.number().min(0).max(100).default(0),
    quantity: z.number().int().min(1).max(1000).optional(),
  })
  .refine((t) => t.totalPaid === undefined || t.totalPaid >= t.priceBeforeTax, () => ({
    message: currentT().errors.totalLessThanTicketPrice,
    path: ['totalPaid'],
  }));

export const expenseSchema = z.object({
  id,
  /** Tidak lagi diisi dari form (kategori sudah cukup); hanya terbaca dari data lama. */
  name: text(80).optional(),
  category: z.enum(EXPENSE_CATEGORIES),
  amount: rupiah,
  note: text(300).optional(),
});

/** Mode festival: beberapa hari + beberapa stage. */
export const festivalDaySchema = z.object({
  id,
  date: isoDate,
  /** Opsional, mis. "Day 1". Kosong = "Hari N" otomatis. */
  label: text(40).optional(),
  /** false = tidak datang di hari ini. Kosong = hadir. */
  attended: z.boolean().optional(),
});
export const festivalStageSchema = z.object({ id, name: text(60).min(1) });
export const festivalSchema = z.object({
  days: z.array(festivalDaySchema).min(1).max(14),
  stages: z.array(festivalStageSchema).max(30).default([]),
});

/** Event batal (dibatalkan penyelenggara) + nasib uang tiketnya. */
export const cancellationSchema = z.object({
  reason: text(300).optional(),
  refundStatus: z.enum(REFUND_STATUSES).default('pending'),
  /** Hanya dipakai bila refundStatus = partial. */
  refundAmount: rupiah.default(0),
});

export const eventPayloadSchema = z.object({
  name: text(120).min(1),
  /** Tanggal event; pada mode festival = hari pertama. */
  date: isoDate,
  venue: text(120).default(''),
  /** Alamat/detail lokasi dari hasil pencarian atau diisi manual (opsional; data lama tidak memilikinya). */
  venueAddress: text(250).optional(),
  city: text(80).default(''),
  category: text(40).min(1),
  description: text(2000).default(''),
  attendance: z.enum(['attended', 'planned', 'skipped', 'cancelled']).default('attended'),
  cancellation: cancellationSchema.optional(),
  festival: festivalSchema.optional(),
  tickets: z.array(ticketSchema).max(30).default([]),
  performers: z
    .array(z.object({
      id,
      name: text(80).min(1),
      /** false = penampilan ini tidak ditonton (telat/pulang duluan). Kosong = ditonton (data lama tetap dianggap ditonton). */
      watched: z.boolean().optional(),
      /** Mode festival: hari & stage penampilan. */
      dayId: id.optional(),
      stageId: id.optional(),
    }))
    .max(100)
    .default([]),
  rundown: z
    .array(
      z.object({
        id,
        start: clock,
        end: clock.optional(),
        title: text(120).min(1),
        note: text(300).optional(),
        dayId: id.optional(),
        stageId: id.optional(),
      }),
    )
    .max(300)
    .default([]),
  hasSetlist: z.boolean().default(false),
  setlist: z
    .array(
      z.object({ id, order: z.number().int().min(1).max(999), title: text(120).min(1), note: text(300).optional() }),
    )
    .max(300)
    .default([]),
  hasAccommodation: z.boolean().default(false),
  expenses: z.array(expenseSchema).max(100).default([]),
});

/** Meta akun terenkripsi (profiles.meta_ciphertext). */
export const vaultMetaSchema = z.object({
  customCategories: z.array(text(40).min(1)).max(50).default([]),
});

export type Ticket = z.infer<typeof ticketSchema>;
export type EventPayload = z.infer<typeof eventPayloadSchema>;
export type VaultMeta = z.infer<typeof vaultMetaSchema>;
export type Attendance = EventPayload['attendance'];
export type Festival = z.infer<typeof festivalSchema>;
export type RefundStatus = (typeof REFUND_STATUSES)[number];

// ---------- Perhitungan (selalu diturunkan, tidak pernah disimpan) ----------
type TicketInput = Pick<Ticket, 'priceBeforeTax'> & Partial<Pick<Ticket, 'totalPaid' | 'taxPercent' | 'quantity'>>;

export function ticketTotals(t: TicketInput) {
  if (t.totalPaid !== undefined) {
    // Model baru: pajak otomatis = total harga - harga tiket. Jumlah selalu 1.
    return { taxAmount: Math.max(0, t.totalPaid - t.priceBeforeTax), unitTotal: t.totalPaid, lineTotal: t.totalPaid };
  }
  // Data lama: harga + pajak persen, dikali jumlah.
  const taxAmount = Math.round((t.priceBeforeTax * (t.taxPercent ?? 0)) / 100);
  const unitTotal = t.priceBeforeTax + taxAmount;
  return { taxAmount, unitTotal, lineTotal: unitTotal * (t.quantity ?? 1) };
}

/**
 * Uang yang kembali dari event batal. Penuh = seluruh total tiket (akomodasi tidak ikut);
 * sebagian = nominal yang diisi, dibatasi agar tidak melebihi total pengeluaran.
 */
export function refundOf(
  e: Pick<EventPayload, 'attendance' | 'cancellation'>, ticketsGross: number, grossTotal: number,
) {
  if (e.attendance !== 'cancelled' || !e.cancellation) return 0;
  if (e.cancellation.refundStatus === 'full') return ticketsGross;
  if (e.cancellation.refundStatus === 'partial') return Math.min(e.cancellation.refundAmount, grossTotal);
  return 0;
}

export function eventTotals(e: EventPayload) {
  const tickets = e.tickets.reduce((sum, t) => sum + ticketTotals(t).lineTotal, 0);
  const accommodation = e.hasAccommodation ? e.expenses.reduce((sum, x) => sum + x.amount, 0) : 0;
  const gross = tickets + accommodation;
  const refund = refundOf(e, tickets, gross);
  // `total` = pengeluaran bersih (sudah dikurangi refund). Refund hanya ada pada event batal.
  return { tickets, accommodation, gross, refund, total: gross - refund };
}

/** Identitas performer untuk statistik: nama dinormalisasi agar "band a" = "Band  A". */
export function performerKey(name: string) {
  return name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('id-ID');
}

/**
 * Apakah penampilan ini ditonton? Tidak ditonton bila ditandai manual, atau bila
 * (mode festival) performer tampil di hari yang tidak dihadiri.
 */
export function isPerformerWatched(
  e: Pick<EventPayload, 'festival'>, p: { watched?: boolean; dayId?: string },
) {
  if (p.watched === false) return false;
  if (p.dayId && e.festival) {
    const day = e.festival.days.find((d) => d.id === p.dayId);
    if (day && day.attended === false) return false;
  }
  return true;
}

export function formatIDR(amount: number, language?: Language) {
  return new Intl.NumberFormat(localeOf(language ?? currentLanguage()), {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}

// ---------- Label tampilan (dari kamus bahasa website) ----------
export function attendanceLabel(a: Attendance, language?: Language): string {
  const t = DICTIONARIES[language ?? currentLanguage()].eventLabels;
  return { attended: t.attendanceAttended, planned: t.attendancePlanned, skipped: t.attendanceSkipped, cancelled: t.attendanceCancelled }[a];
}

export function refundLabel(s: RefundStatus, language?: Language): string {
  const t = DICTIONARIES[language ?? currentLanguage()].eventLabels;
  return { pending: t.refundPending, none: t.refundNone, partial: t.refundPartial, full: t.refundFull }[s];
}

/** Kategori bawaan diterjemahkan; kategori buatan pengguna ditampilkan apa adanya. */
export function categoryLabel(name: string, language?: Language): string {
  const t = DICTIONARIES[language ?? currentLanguage()].eventLabels;
  const map: Record<string, string> = {
    Konser: t.categoryConcert, Festival: t.categoryFestival, Gigs: t.categoryGigs, Showcase: t.categoryShowcase,
    'Mini Concert': t.categoryMiniConcert, Tour: t.categoryTour, 'Event Kampus': t.categoryCampusEvent, Lainnya: t.categoryOther,
  };
  return map[name] ?? name;
}

export function expenseCategoryLabel(name: string, language?: Language): string {
  const t = DICTIONARIES[language ?? currentLanguage()].eventLabels;
  const map: Record<string, string> = {
    Transportasi: t.expenseTransport, Bensin: t.expenseFuel, Parkir: t.expenseParking, Tol: t.expenseToll,
    Penginapan: t.expenseLodging, 'Makan dan minum': t.expenseFoodDrink, Merchandise: t.expenseMerchandise,
    'Biaya lainnya': t.expenseOther, Tiket: t.tickets,
  };
  return map[name] ?? name;
}

/** Periode pembelian bawaan yang berbahasa Indonesia diterjemahkan; sisanya (Early Bird, Presale, ...) apa adanya. */
export function purchasePeriodLabel(name: string, language?: Language): string {
  const t = DICTIONARIES[language ?? currentLanguage()].eventLabels;
  const map: Record<string, string> = {
    Reguler: t.periodRegular, 'Beli dari orang lain': t.periodResale, 'Gratis': t.periodFree, 'Undangan': t.periodInvitation,
    'Gratis / Undangan': t.periodFreeOrInvitation, // nilai lama (sebelum dipisah)
    'Tidak dicatat': t.notRecorded,
  };
  return map[name] ?? name;
}

export function ticketCategoryLabel(name: string, language?: Language): string {
  return name === 'Terusan' ? DICTIONARIES[language ?? currentLanguage()].eventLabels.ticketAllPass : name;
}

export function formatDateLong(isoDate: string, language?: Language) {
  return new Date(`${isoDate}T00:00:00`).toLocaleDateString(localeOf(language ?? currentLanguage()), { day: 'numeric', month: 'long', year: 'numeric' });
}

// ---------- Festival ----------
export function sortedDays(f: Festival) {
  return [...f.days].sort((a, b) => a.date.localeCompare(b.date));
}

export function festivalDayLabel(f: Festival, dayId: string, language?: Language) {
  const days = sortedDays(f);
  const i = days.findIndex((d) => d.id === dayId);
  if (i < 0) return '';
  return days[i].label?.trim() || fill(DICTIONARIES[language ?? currentLanguage()].eventLabels.day, { n: i + 1 });
}

export function stageName(f: Festival | undefined, stageId?: string) {
  return (stageId && f?.stages.find((s) => s.id === stageId)?.name) || '';
}

/** Tanggal mulai & selesai event (sama untuk event satu hari). */
export function eventDateRange(e: Pick<EventPayload, 'date' | 'festival'>) {
  if (!e.festival) return { start: e.date, end: e.date };
  const days = sortedDays(e.festival);
  return { start: days[0].date, end: days[days.length - 1].date };
}

/** "12-14 Desember 2026" untuk festival; tanggal biasa untuk event satu hari. */
export function formatEventDates(e: Pick<EventPayload, 'date' | 'festival'>, language?: Language) {
  const { start, end } = eventDateRange(e);
  if (start === end) return formatDateLong(start, language);
  const a = new Date(`${start}T00:00:00`);
  const b = new Date(`${end}T00:00:00`);
  if (a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()) {
    const month = a.toLocaleDateString(localeOf(language ?? currentLanguage()), { month: 'long', year: 'numeric' });
    return `${a.getDate()}\u2013${b.getDate()} ${month}`;
  }
  return `${formatDateLong(start, language)} \u2013 ${formatDateLong(end, language)}`;
}
