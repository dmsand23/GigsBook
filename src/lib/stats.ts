// src/lib/stats.ts
// Semua statistik DIHITUNG dari event yang sudah didekripsi. Tidak ada angka yang disimpan manual.
// Hanya event berstatus "attended" yang dihitung.
import { eventTotals, isPerformerWatched, performerKey, ticketTotals } from '@/lib/schemas/event';
import type { EventRecord } from '@/lib/data/events';
import { currentLocale } from '@/lib/i18n/dictionaries';

/** Urutan performer: jumlah terbanyak, lalu terakhir ditonton (terbaru dulu), lalu abjad. */
function byRank(a: { name: string; count: number; last: string }, b: { name: string; count: number; last: string }) {
  return b.count - a.count || b.last.localeCompare(a.last) || a.name.localeCompare(b.name, 'id-ID');
}
const latest = (a: string, b: string) => (a > b ? a : b);

/** Nama bulan sesuai bahasa website aktif. */
export function monthNames(short = false): string[] {
  const fmt = new Intl.DateTimeFormat(currentLocale(), { month: short ? 'short' : 'long' });
  return Array.from({ length: 12 }, (_, i) => fmt.format(new Date(2024, i, 1)));
}

export function computeOverview(events: EventRecord[]) {
  const attended = events.filter((e) => e.payload.attendance === 'attended');
  let ticketsTotal = 0;
  let accommodationTotal = 0;
  const performers = new Map<string, { name: string; count: number; last: string }>();
  const categories = new Map<string, number>();

  for (const e of attended) {
    const t = eventTotals(e.payload);
    ticketsTotal += t.tickets;
    accommodationTotal += t.accommodation;
    categories.set(e.payload.category, (categories.get(e.payload.category) ?? 0) + 1);
    const seen = new Set<string>(); // performer yang tercatat dua kali di satu event hanya dihitung sekali
    for (const p of e.payload.performers) {
      if (!isPerformerWatched(e.payload, p)) continue; // tidak ditonton (atau hari festival tidak dihadiri) = tidak dihitung
      const key = performerKey(p.name);
      if (seen.has(key)) continue;
      seen.add(key);
      const entry = performers.get(key) ?? { name: p.name, count: 0, last: '' };
      entry.count += 1;
      entry.last = latest(entry.last, e.payload.date);
      performers.set(key, entry);
    }
  }

  const totalEvents = attended.length;
  const totalSpent = ticketsTotal + accommodationTotal;
  return {
    totalEvents,
    ticketsTotal,
    accommodationTotal,
    totalSpent,
    averagePerEvent: totalEvents ? Math.round(totalSpent / totalEvents) : 0,
    topPerformers: [...performers.values()].sort(byRank),
    categories: [...categories.entries()]
      .map(([name, count]) => ({ name, count, percent: Math.round((count / totalEvents) * 100) }))
      .sort((a, b) => b.count - a.count),
    recent: attended.slice(0, 4), // events sudah terurut tanggal terbaru
  };
}

// ---------------------------------------------------------------------------
// Statistik lanjutan (halaman Statistics & Performers)
// ---------------------------------------------------------------------------

/** year: '' = semua tahun; month: '' = semua bulan, atau '01'..'12'. */
export function filterEvents(events: EventRecord[], year: string, month: string) {
  return events.filter(({ payload: p }) => (!year || p.date.startsWith(year)) && (!month || p.date.slice(5, 7) === month));
}

export function computeStats(events: EventRecord[], year: string, month: string) {
  const scoped = filterEvents(events, year, month);
  const overview = computeOverview(scoped);
  const attended = scoped.filter((e) => e.payload.attendance === 'attended');

  const expenseMap = new Map<string, number>();
  const bump = (key: string, value: number) => expenseMap.set(key, (expenseMap.get(key) ?? 0) + value);
  const monthCount = new Array<number>(12).fill(0);
  const monthSpent = new Array<number>(12).fill(0);
  const yearMap = new Map<string, { year: string; count: number; spent: number }>();

  for (const e of attended) {
    const t = eventTotals(e.payload);
    if (t.tickets) bump('Tiket', t.tickets);
    if (e.payload.hasAccommodation) for (const x of e.payload.expenses) bump(x.category, x.amount);
    const m = Number(e.payload.date.slice(5, 7)) - 1;
    monthCount[m] += 1;
    monthSpent[m] += t.total;
    const y = e.payload.date.slice(0, 4);
    const row = yearMap.get(y) ?? { year: y, count: 0, spent: 0 };
    row.count += 1;
    row.spent += t.total;
    yearMap.set(y, row);
  }

  const perYear = [...yearMap.values()].sort((a, b) => b.year.localeCompare(a.year));
  const period = year
    ? monthNames(true).map((label, i) => ({ label, count: monthCount[i], spent: monthSpent[i] }))
    : [...perYear].reverse().map((r) => ({ label: r.year, count: r.count, spent: r.spent }));

  const topMonthIndex = monthCount.indexOf(Math.max(...monthCount));
  const topYear = [...perYear].sort((a, b) => b.count - a.count || b.year.localeCompare(a.year))[0];

  return {
    overview,
    expenseByCategory: [...expenseMap.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value),
    period,
    perYear,
    busiestMonth: monthCount[topMonthIndex] > 0 ? { label: monthNames()[topMonthIndex], count: monthCount[topMonthIndex] } : null,
    busiestYear: topYear ? { year: topYear.year, count: topYear.count } : null,
  };
}

/** Semua performer dari event berstatus hadir, beserta event terkait. Identitas = performerKey. */
export function performerIndex(events: EventRecord[]) {
  const map = new Map<string, { key: string; name: string; count: number; events: EventRecord[] }>();
  for (const e of events) {
    if (e.payload.attendance !== 'attended') continue;
    const seen = new Set<string>();
    for (const p of e.payload.performers) {
      if (!isPerformerWatched(e.payload, p)) continue; // tidak ditonton (atau hari festival tidak dihadiri) = tidak dihitung
      const key = performerKey(p.name);
      if (seen.has(key)) continue;
      seen.add(key);
      const row = map.get(key) ?? { key, name: p.name, count: 0, events: [] };
      row.count += 1;
      row.events.push(e);
      map.set(key, row);
    }
  }
  return [...map.values()]
    .map((r) => ({ ...r, events: [...r.events].sort((a, b) => b.payload.date.localeCompare(a.payload.date)) }))
    .sort((a, b) => byRank({ ...a, last: a.events[0].payload.date }, { ...b, last: b.events[0].payload.date }));
}

// ====================== Statistik halaman Statistics & Performers ======================

export interface StatFilter {
  /** '' = semua tahun */
  year: string;
  /** '' = semua bulan; '1'..'12' */
  month: string;
}

export const attendedEvents = (events: EventRecord[]) => events.filter((e) => e.payload.attendance === 'attended');

export function availableYears(events: EventRecord[]) {
  return [...new Set(attendedEvents(events).map((e) => e.payload.date.slice(0, 4)))].sort().reverse();
}

function bump(map: Map<string, { count: number; spent: number }>, key: string, spent: number) {
  const entry = map.get(key) ?? { count: 0, spent: 0 };
  entry.count += 1;
  entry.spent += spent;
  map.set(key, entry);
}

function mostActive(map: Map<string, { count: number; spent: number }>) {
  let best: { key: string; count: number; spent: number } | null = null;
  for (const [key, v] of map) {
    if (!best || v.count > best.count || (v.count === best.count && v.spent > best.spent)) best = { key, ...v };
  }
  return best;
}

export function computeStatistics(events: EventRecord[], filter: StatFilter) {
  const all = attendedEvents(events);
  const month = filter.month ? filter.month.padStart(2, '0') : '';
  const list = all.filter(
    (e) => (!filter.year || e.payload.date.startsWith(filter.year)) && (!month || e.payload.date.slice(5, 7) === month),
  );

  let ticketsTotal = 0;
  let accommodationTotal = 0;
  const spendingByCategory = new Map<string, number>();
  const categories = new Map<string, number>();
  const performers = new Map<string, { name: string; count: number; last: string }>();
  const perMonth = new Map<string, number>(); // untuk grafik tahun terpilih (spent per bulan)
  const periods = new Map<string, { count: number; spent: number }>(); // periode pembelian tiket

  for (const e of list) {
    const t = eventTotals(e.payload);
    ticketsTotal += t.tickets;
    accommodationTotal += t.accommodation;
    if (t.tickets) spendingByCategory.set('Tiket', (spendingByCategory.get('Tiket') ?? 0) + t.tickets);
    if (e.payload.hasAccommodation) {
      for (const x of e.payload.expenses) spendingByCategory.set(x.category, (spendingByCategory.get(x.category) ?? 0) + x.amount);
    }
    for (const tk of e.payload.tickets) bump(periods, tk.period?.trim() || 'Tidak dicatat', ticketTotals(tk).lineTotal);
    categories.set(e.payload.category, (categories.get(e.payload.category) ?? 0) + 1);
    perMonth.set(e.payload.date.slice(0, 7), (perMonth.get(e.payload.date.slice(0, 7)) ?? 0) + t.total);
    const seen = new Set<string>();
    for (const p of e.payload.performers) {
      if (!isPerformerWatched(e.payload, p)) continue; // tidak ditonton (atau hari festival tidak dihadiri) = tidak dihitung
      const key = performerKey(p.name);
      if (seen.has(key)) continue;
      seen.add(key);
      const entry = performers.get(key) ?? { name: p.name, count: 0, last: '' };
      entry.count += 1;
      entry.last = latest(entry.last, e.payload.date);
      performers.set(key, entry);
    }
  }

  const totalEvents = list.length;
  const totalSpent = ticketsTotal + accommodationTotal;

  // Seri pengeluaran per periode: tahun dipilih -> 12 bulan; semua tahun -> per tahun.
  const perYearSpent = new Map<string, number>();
  for (const e of list) perYearSpent.set(e.payload.date.slice(0, 4), (perYearSpent.get(e.payload.date.slice(0, 4)) ?? 0) + eventTotals(e.payload).total);
  const periodSeries = filter.year
    ? monthNames(true).map((label, i) => ({ label, value: perMonth.get(`${filter.year}-${String(i + 1).padStart(2, '0')}`) ?? 0 }))
    : [...perYearSpent.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([label, value]) => ({ label, value }));

  // Statistik tambahan: sepanjang waktu (tidak terpengaruh filter).
  const monthsAll = new Map<string, { count: number; spent: number }>();
  const yearsAll = new Map<string, { count: number; spent: number }>();
  for (const e of all) {
    const spent = eventTotals(e.payload).total;
    bump(monthsAll, e.payload.date.slice(0, 7), spent);
    bump(yearsAll, e.payload.date.slice(0, 4), spent);
  }
  const activeMonth = mostActive(monthsAll);
  const activeYear = mostActive(yearsAll);

  const categoryList = [...categories.entries()]
    .map(([name, count]) => ({ name, count, percent: totalEvents ? (count / totalEvents) * 100 : 0 }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  // Event batal pada periode yang sama: tidak masuk hitungan "hadir", tapi uang yang hangus dicatat terpisah.
  const cancelledList = events.filter(
    (e) => e.payload.attendance === 'cancelled'
      && (!filter.year || e.payload.date.startsWith(filter.year)) && (!month || e.payload.date.slice(5, 7) === month),
  );
  const cancelled = cancelledList.reduce(
    (acc, e) => {
      const t = eventTotals(e.payload);
      return { count: acc.count + 1, paid: acc.paid + t.gross, refunded: acc.refunded + t.refund, lost: acc.lost + t.total };
    },
    { count: 0, paid: 0, refunded: 0, lost: 0 },
  );

  return {
    totalEvents,
    ticketsTotal,
    accommodationTotal,
    totalSpent,
    averagePerEvent: totalEvents ? Math.round(totalSpent / totalEvents) : 0,
    ticketPeriods: [...periods.entries()]
      .map(([label, v]) => ({ label, count: v.count, spent: v.spent }))
      .sort((a, b) => b.count - a.count || b.spent - a.spent),
    cancelled,
    categories: categoryList,
    performers: [...performers.values()].sort(byRank),
    spendingByCategory: [...spendingByCategory.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value),
    periodSeries,
    extras: {
      topCategory: categoryList[0] ?? null,
      activeMonth: activeMonth
        ? { label: `${monthNames()[Number(activeMonth.key.slice(5, 7)) - 1]} ${activeMonth.key.slice(0, 4)}`, count: activeMonth.count }
        : null,
      activeYear: activeYear ? { label: activeYear.key, count: activeYear.count } : null,
      perYear: [...yearsAll.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([label, v]) => ({ label, count: v.count, spent: v.spent })),
    },
  };
}

export function computePerformers(events: EventRecord[]) {
  const map = new Map<string, { key: string; name: string; count: number; events: { id: string; name: string; date: string }[] }>();
  for (const e of attendedEvents(events)) {
    const seen = new Set<string>();
    for (const p of e.payload.performers) {
      if (!isPerformerWatched(e.payload, p)) continue; // tidak ditonton (atau hari festival tidak dihadiri) = tidak dihitung
      const key = performerKey(p.name);
      if (seen.has(key)) continue;
      seen.add(key);
      const entry = map.get(key) ?? { key, name: p.name, count: 0, events: [] };
      entry.count += 1;
      entry.events.push({ id: e.id, name: e.payload.name, date: e.payload.date });
      map.set(key, entry);
    }
  }
  const list = [...map.values()];
  for (const x of list) x.events.sort((a, b) => b.date.localeCompare(a.date));
  return list.sort((a, b) => byRank({ ...a, last: a.events[0].date }, { ...b, last: b.events[0].date }));
}
