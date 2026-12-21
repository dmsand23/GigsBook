'use client';
// src/app/(app)/dashboard/page.tsx - ringkasan dari data nyata (didekripsi di perangkat).
import Link from 'next/link';
import { useMemo } from 'react';
import { Alert, Card, Spinner } from '@/components/ui';
import { useEvents } from '@/components/providers/events-provider';
import { useSession } from '@/components/providers/session-provider';
import { computeOverview } from '@/lib/stats';
import { categoryLabel, eventDateRange, formatEventDates, formatIDR } from '@/lib/schemas/event';
import { fill, useLanguage } from '@/lib/i18n';

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <Card>
      <p className="text-sm font-medium text-muted">{label}</p>
      <p className="mt-1.5 break-words text-2xl font-extrabold tracking-tight lg:text-3xl">{value}</p>
      {sub && <p className="mt-1 text-xs text-muted">{sub}</p>}
    </Card>
  );
}

export default function DashboardPage() {
  const { events, loading, error, failed } = useEvents();
  const { displayName } = useSession();
  const { t } = useLanguage();
  const o = useMemo(() => computeOverview(events), [events]);
  const upcoming = useMemo(() => {
    const today = new Date().toLocaleDateString('sv-SE');
    return events
      .filter((e) => e.payload.attendance === 'planned' && eventDateRange(e.payload).end >= today)
      .sort((a, b) => eventDateRange(a.payload).start.localeCompare(eventDateRange(b.payload).start))
      .slice(0, 4);
  }, [events]);

  if (loading) return <Spinner label={t.common.decrypting} />;

  return (
    <div className="flex flex-col gap-6 lg:gap-8">
      <div>
        <h1 className="text-3xl font-extrabold lg:text-4xl">{t.nav.dashboard}</h1>
        <p className="mt-1 text-sm text-muted">{displayName ? fill(t.pages.dashboardGreeting, { name: displayName }) : ''}{t.pages.dashboardSubtitle}</p>
      </div>

      {error && <Alert tone="error">{error}</Alert>}
      {failed > 0 && <Alert tone="warning">{fill(t.dashboard.unreadableEvents, { count: failed })}</Alert>}

      {events.length === 0 && !error ? (
        <Card className="flex flex-col items-center gap-3 py-12 text-center">
          <p className="text-lg font-bold">{t.dashboard.noEvents}</p>
          <p className="max-w-sm text-sm text-muted">{t.dashboard.noEventsHint}</p>
          <Link prefetch href="/events" className="mt-2 inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-4 font-bold text-white hover:opacity-90">
            {t.dashboard.openMyEvents}
          </Link>
        </Card>
      ) : (
        <>
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:gap-5 2xl:grid-cols-4">
            <Stat label={t.dashboard.totalEvents} value={String(o.totalEvents)} />
            <Stat label={t.dashboard.totalSpending} value={formatIDR(o.totalSpent)} sub={fill(t.dashboard.spendingBreakdown, { tickets: formatIDR(o.ticketsTotal), accommodation: formatIDR(o.accommodationTotal) })} />
            <Stat label={t.dashboard.averagePerEvent} value={formatIDR(o.averagePerEvent)} />
            <Stat label={t.dashboard.topPerformer} value={o.topPerformers[0]?.name ?? '-'} sub={o.topPerformers[0] ? fill(t.dashboard.watchedTimes, { count: o.topPerformers[0].count }) : t.dashboard.noPerformersYet} />
          </section>

          <section className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-5">
            <Card>
              <h2 className="mb-4 text-base font-bold">{t.dashboard.eventCategory}</h2>
              <ul className="flex flex-col gap-3 text-sm">
                {o.categories.map((c) => (
                  <li key={c.name}>
                    <div className="mb-1 flex justify-between"><span>{categoryLabel(c.name)}</span><span className="font-bold">{c.count} · {c.percent}%</span></div>
                    <div className="h-2 rounded bg-accent-soft" role="presentation"><div className="h-2 rounded bg-accent" style={{ width: `${c.percent}%` }} /></div>
                  </li>
                ))}
              </ul>
            </Card>
            <Card>
              <h2 className="mb-4 text-base font-bold">{t.dashboard.mostWatchedPerformers}</h2>
              {o.topPerformers.length === 0 ? (
                <p className="text-sm text-muted">{t.dashboard.addPerformerHint}</p>
              ) : (
                <ul className="flex flex-col gap-3 text-sm">
                  {o.topPerformers.slice(0, 5).map((p) => (
                    <li key={p.name}>
                      <div className="mb-1 flex justify-between"><span>{p.name}</span><span className="font-bold">{fill(t.dashboard.times, { count: p.count })}</span></div>
                      <div className="h-2 rounded bg-accent-soft" role="presentation"><div className="h-2 rounded bg-accent" style={{ width: `${(p.count / o.topPerformers[0].count) * 100}%` }} /></div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </section>

          {upcoming.length > 0 && (
            <section>
              <h2 className="mb-4 text-xl font-bold">{t.dashboard.upcomingEvents}</h2>
              <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:gap-5 xl:grid-cols-3 2xl:grid-cols-4">
                {upcoming.map((e) => (
                  <li key={e.id}>
                    <Link prefetch href={`/events/${e.id}`} className="block h-full rounded-2xl border border-border bg-surface p-5 transition hover:border-accent hover:bg-accent-soft">
                      <p className="font-bold">{e.payload.name}</p>
                      <p className="mt-1 text-sm text-muted">{formatEventDates(e.payload)}{e.payload.city ? ` · ${e.payload.city}` : ''}</p>
                      <p className="mt-2 text-sm font-medium">{categoryLabel(e.payload.category)}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {o.recent.length > 0 && (
            <section>
              <h2 className="mb-4 text-xl font-bold">{t.dashboard.recentlyAttended}</h2>
              <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:gap-5 xl:grid-cols-3 2xl:grid-cols-4">
                {o.recent.map((e) => (
                  <li key={e.id}>
                    <Link prefetch href={`/events/${e.id}`} className="block h-full rounded-2xl border border-border bg-surface p-5 transition hover:border-accent hover:bg-accent-soft">
                      <p className="font-bold">{e.payload.name}</p>
                      <p className="mt-1 text-sm text-muted">{formatEventDates(e.payload)}{e.payload.city ? ` · ${e.payload.city}` : ''}</p>
                      <p className="mt-2 text-sm font-medium">{categoryLabel(e.payload.category)}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
