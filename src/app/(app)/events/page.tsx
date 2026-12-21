'use client';
// src/app/(app)/events/page.tsx - My Events: pencarian, filter tahun/kategori, urutan tanggal.
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { useEvents } from '@/components/providers/events-provider';
import { Alert, Card, Input, Select, Spinner } from '@/components/ui';
import { attendanceLabel, categoryLabel, eventTotals, formatEventDates, formatIDR } from '@/lib/schemas/event';
import { fill, useLanguage } from '@/lib/i18n';

export default function EventsPage() {
  const { t } = useLanguage();
  const { events, loading, error, failed } = useEvents();
  const [query, setQuery] = useState('');
  const [year, setYear] = useState('');
  const [category, setCategory] = useState('');
  const [order, setOrder] = useState<'desc' | 'asc'>('desc');

  const years = useMemo(() => [...new Set(events.map((e) => e.payload.date.slice(0, 4)))].sort().reverse(), [events]);
  const categories = useMemo(() => [...new Set(events.map((e) => e.payload.category))].sort(), [events]);
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = events.filter(({ payload: p }) => {
      if (year && !p.date.startsWith(year)) return false;
      if (category && p.category !== category) return false;
      if (!needle) return true;
      return [p.name, p.venue, p.city, ...p.performers.map((x) => x.name)].some((s) => s.toLowerCase().includes(needle));
    });
    return list.sort((a, b) => (order === 'desc' ? b.payload.date.localeCompare(a.payload.date) : a.payload.date.localeCompare(b.payload.date)));
  }, [events, query, year, category, order]);

  if (loading) return <Spinner label={t.common.decrypting} />;

  return (
    <div className="flex flex-col gap-5 lg:gap-6">
      <div>
        <h1 className="text-3xl font-extrabold lg:text-4xl">{t.nav.myEvents}</h1>
        <p className="mt-1 text-sm text-muted">{t.pages.myEventsSubtitle}</p>
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      {failed > 0 && <Alert tone="warning">{fill(t.eventsList.unreadableEvents, { count: failed })}</Alert>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-[2fr_1fr_1fr_1fr]">
        <div className="relative col-span-2 md:col-span-1">
          <Search size={16} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <Input aria-label={t.eventsList.searchLabel} placeholder={t.eventsList.searchPlaceholder} className="pl-9" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <Select aria-label={t.eventsList.filterYear} value={year} onChange={(e) => setYear(e.target.value)}><option value="">{t.eventsList.allYears}</option>{years.map((y) => <option key={y}>{y}</option>)}</Select>
        <Select aria-label={t.eventsList.filterCategory} value={category} onChange={(e) => setCategory(e.target.value)}><option value="">{t.eventsList.allCategories}</option>{categories.map((c) => <option key={c} value={c}>{categoryLabel(c)}</option>)}</Select>
        <Select aria-label={t.eventsList.sortDate} value={order} onChange={(e) => setOrder(e.target.value as 'asc' | 'desc')}><option value="desc">{t.eventsList.newestFirst}</option><option value="asc">{t.eventsList.oldestFirst}</option></Select>
      </div>

      {events.length === 0 ? (
        <Card className="flex flex-col items-center gap-3 py-12 text-center">
          <p className="text-lg font-bold">{t.eventsList.noEvents}</p>
          <Link prefetch href="/events/new" className="inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-4 font-bold text-white">{t.eventsList.addFirstEvent}</Link>
        </Card>
      ) : filtered.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted">{t.eventsList.noMatchingEvents}</p>
      ) : (
        <>
          <p className="text-sm text-muted">{fill(t.eventsList.eventCount, { count: filtered.length })}</p>
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:gap-5 xl:grid-cols-3">
            {filtered.map((e) => {
              const p = e.payload;
              return (
                <li key={e.id}>
                  <Link prefetch href={`/events/${e.id}`} className="flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-surface transition hover:border-accent">
                    <div className="flex flex-1 flex-col gap-1.5 p-5">
                      <p className="font-bold">{p.name}</p>
                      <p className="text-sm text-muted">{formatEventDates(p)}{p.city ? ` · ${p.city}` : ''}</p>
                      <div className="mt-auto flex flex-wrap items-center gap-2 pt-2 text-xs font-medium">
                        <span className="rounded-full bg-accent-soft px-2.5 py-1 text-accent-fg">{categoryLabel(p.category)}</span>
                        {p.festival && (p.festival.days.length > 1 || p.festival.stages.length > 1) && (
                          <span className="rounded-full border border-border px-2.5 py-1">
                            {[p.festival.days.length > 1 ? fill(t.eventsList.daysCount, { count: p.festival.days.length }) : '', p.festival.stages.length > 1 ? fill(t.eventsList.stagesCount, { count: p.festival.stages.length }) : ''].filter(Boolean).join(' · ')}
                          </span>
                        )}
                        {p.attendance !== 'attended' && (
                          <span className={`rounded-full border px-2.5 py-1 ${p.attendance === 'cancelled' ? 'border-red-500/40 bg-red-500/10 text-red-800 dark:text-red-300' : 'border-border'}`}>{attendanceLabel(p.attendance)}</span>
                        )}
                        <span className="ml-auto text-sm font-bold">{formatIDR(eventTotals(p).total)}{p.attendance === 'cancelled' && <span className="ml-1 text-xs font-normal text-muted">{t.eventsList.lostMoney}</span>}</span>
                      </div>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
