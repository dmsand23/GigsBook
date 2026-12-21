'use client';
// src/app/(app)/statistics/page.tsx - semua angka dihitung dari event yang sudah didekripsi.
import { useMemo, useState } from 'react';
import { BarList, ColumnChart, DonutChart, formatCompactIDR } from '@/components/charts';
import { useEvents } from '@/components/providers/events-provider';
import { Card, Select, Spinner } from '@/components/ui';
import { categoryLabel, expenseCategoryLabel, formatIDR, purchasePeriodLabel } from '@/lib/schemas/event';
import { availableYears, computeStatistics, monthNames } from '@/lib/stats';
import { fill, useLanguage } from '@/lib/i18n';

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <Card>
      <p className="text-sm font-medium text-muted">{label}</p>
      <p className="mt-1.5 break-words text-xl font-extrabold tracking-tight lg:text-2xl">{value}</p>
      {sub && <p className="mt-1 text-xs text-muted">{sub}</p>}
    </Card>
  );
}

export default function StatisticsPage() {
  const { t, language } = useLanguage();
  const { events, loading } = useEvents();
  const [year, setYear] = useState('');
  const [month, setMonth] = useState('');
  const years = useMemo(() => availableYears(events), [events]);
  const s = useMemo(() => computeStatistics(events, { year, month }), [events, year, month, language]); // language: label bulan ikut bahasa aktif

  if (loading) return <Spinner label={t.common.decrypting} />;
  const periodLabel = [month ? monthNames()[Number(month) - 1] : '', year].filter(Boolean).join(' ') || t.pages.allTime;

  return (
    <div className="flex flex-col gap-6 lg:gap-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold lg:text-4xl">{t.nav.statistics}</h1>
          <p className="mt-1 text-sm text-muted">{fill(t.pages.statisticsSubtitle, { period: periodLabel })}</p>
        </div>
        <div className="flex gap-2">
          <Select aria-label={t.statistics.filterYear} value={year} onChange={(e) => setYear(e.target.value)}><option value="">{t.statistics.allYears}</option>{years.map((y) => <option key={y}>{y}</option>)}</Select>
          <Select aria-label={t.statistics.filterMonth} value={month} onChange={(e) => setMonth(e.target.value)}><option value="">{t.statistics.allMonths}</option>{monthNames().map((m, i) => <option key={i} value={String(i + 1)}>{m}</option>)}</Select>
        </div>
      </div>

      {s.totalEvents === 0 ? (
        <Card className="py-12 text-center text-sm text-muted">{t.statistics.noAttendedInPeriod}</Card>
      ) : (
        <>
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:gap-5 2xl:grid-cols-4">
            <Stat label={t.statistics.totalEvents} value={String(s.totalEvents)} />
            <Stat label={t.statistics.totalSpending} value={formatIDR(s.totalSpent)} />
            <Stat label={t.statistics.ticketsAccommodation} value={formatCompactIDR(s.ticketsTotal)} sub={fill(t.statistics.accommodationSub, { amount: formatIDR(s.accommodationTotal) })} />
            <Stat label={t.statistics.averagePerEvent} value={formatIDR(s.averagePerEvent)} />
          </section>

          <section className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-5">
            <Card><h2 className="mb-4 font-bold">{t.statistics.eventCategory}</h2><DonutChart items={s.categories.map((c) => ({ label: categoryLabel(c.name), value: c.count }))} centerLabel={t.statistics.eventsCenter} /></Card>
            <Card><h2 className="mb-4 font-bold">{t.statistics.spendingByCategory}</h2>{s.spendingByCategory.length ? <BarList items={s.spendingByCategory.map((x) => ({ label: expenseCategoryLabel(x.label), value: x.value }))} format={formatIDR} /> : <p className="text-sm text-muted">{t.statistics.noSpending}</p>}</Card>
          </section>

          <Card>
            <h2 className="mb-1 font-bold">{t.statistics.ticketPurchasePeriod}</h2>
            <p className="mb-4 text-xs text-muted">{fill(t.statistics.ticketPeriodHint, { period: periodLabel, notRecorded: t.eventLabels.notRecorded })}</p>
            {s.ticketPeriods.length ? <BarList items={s.ticketPeriods.map((x) => ({ label: `${purchasePeriodLabel(x.label)} (${formatCompactIDR(x.spent)})`, value: x.count }))} format={(n) => fill(t.statistics.ticketsCount, { count: n })} /> : <p className="text-sm text-muted">{t.statistics.noTicketsRecorded}</p>}
          </Card>

          <Card>
            <h2 className="mb-4 font-bold">{year ? fill(t.statistics.spendingPerMonth, { year }) : t.statistics.spendingPerYear}</h2>
            <ColumnChart items={s.periodSeries} ariaLabel={year ? fill(t.statistics.spendingPerMonthAria, { year }) : t.statistics.spendingPerYear} />
          </Card>

          <section className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-5">
            <Card>
              <h2 className="mb-4 font-bold">{fill(t.statistics.performerHeading, { period: periodLabel })}</h2>
              {s.performers.length === 0 ? <p className="text-sm text-muted">{t.statistics.noPerformers}</p> : (
                <table className="w-full text-left text-sm">
                  <thead className="text-muted"><tr><th className="py-2 font-medium">{t.statistics.performerColumn}</th><th className="text-right font-medium">{t.statistics.watchedCountColumn}</th></tr></thead>
                  <tbody>{s.performers.slice(0, 10).map((p) => <tr key={p.name} className="border-t border-border"><td className="py-2 pr-3">{p.name}</td><td className="text-right font-bold">{fill(t.statistics.times, { count: p.count })}</td></tr>)}</tbody>
                </table>
              )}
            </Card>
            <Card>
              <h2 className="mb-4 font-bold">{t.statistics.allTimeHeading}</h2>
              <dl className="flex flex-col gap-3 text-sm">
                <div className="flex justify-between gap-3"><dt className="text-muted">{t.statistics.topCategory}</dt><dd className="font-bold">{s.extras.topCategory ? `${categoryLabel(s.extras.topCategory.name)} (${s.extras.topCategory.count})` : '-'}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-muted">{t.statistics.mostActiveMonth}</dt><dd className="font-bold">{s.extras.activeMonth ? `${s.extras.activeMonth.label} (${fill(t.statistics.eventCountValue, { count: s.extras.activeMonth.count })})` : '-'}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-muted">{t.statistics.mostActiveYear}</dt><dd className="font-bold">{s.extras.activeYear ? `${s.extras.activeYear.label} (${fill(t.statistics.eventCountValue, { count: s.extras.activeYear.count })})` : '-'}</dd></div>
              </dl>
              {s.extras.perYear.length > 0 && (
                <table className="mt-4 w-full text-left text-sm">
                  <thead className="text-muted"><tr><th className="py-2 font-medium">{t.statistics.yearColumn}</th><th className="font-medium">{t.statistics.eventColumn}</th><th className="text-right font-medium">{t.statistics.spendingColumn}</th></tr></thead>
                  <tbody>{s.extras.perYear.map((y) => <tr key={y.label} className="border-t border-border"><td className="py-2">{y.label}</td><td>{y.count}</td><td className="text-right font-bold">{formatIDR(y.spent)}</td></tr>)}</tbody>
                </table>
              )}
            </Card>
          </section>
        </>
      )}

      {s.cancelled.count > 0 && (
        <Card>
          <h2 className="mb-1 font-bold">{fill(t.statistics.cancelledHeading, { period: periodLabel })}</h2>
          <p className="mb-4 text-xs text-muted">{t.statistics.cancelledHint}</p>
          <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
            <div><dt className="text-muted">{t.statistics.cancelledEvents}</dt><dd className="font-bold">{s.cancelled.count}</dd></div>
            <div><dt className="text-muted">{t.statistics.paid}</dt><dd className="font-bold">{formatIDR(s.cancelled.paid)}</dd></div>
            <div><dt className="text-muted">{t.statistics.refund}</dt><dd className="font-bold">{formatIDR(s.cancelled.refunded)}</dd></div>
            <div><dt className="text-muted">{t.statistics.lostMoney}</dt><dd className="font-bold text-accent-fg">{formatIDR(s.cancelled.lost)}</dd></div>
          </dl>
        </Card>
      )}
    </div>
  );
}
