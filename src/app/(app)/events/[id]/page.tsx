'use client';
// src/app/(app)/events/[id]/page.tsx - detail event: Info / Rundown / Setlist / Biaya + edit, duplikasi, hapus.
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { Copy, Pencil, Trash2 } from 'lucide-react';
import { useEvents } from '@/components/providers/events-provider';
import { useSession } from '@/components/providers/session-provider';
import { ShareEventButton } from '@/components/share-event-button';
import { useToast } from '@/components/toast';
import { Alert, Button, Card, Spinner } from '@/components/ui';
import { deleteEvent, saveEvent } from '@/lib/data/events';
import {
  attendanceLabel, categoryLabel, eventTotals, expenseCategoryLabel, festivalDayLabel, formatDateLong, formatEventDates,
  formatIDR, isPerformerWatched, purchasePeriodLabel, refundLabel, sortedDays, stageName, ticketCategoryLabel,
  ticketTotals, type EventPayload,
} from '@/lib/schemas/event';
import { fill, useLanguage, type Dictionary } from '@/lib/i18n';

const TAB_IDS = ['info', 'rundown', 'setlist', 'cost'] as const;

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-4">
      <dt className="w-32 shrink-0 text-sm text-muted lg:w-40">{label}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}

const shortDate = (iso: string, locale: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'short' });

/** Mengelompokkan baris per hari festival (hari tanpa data dilewati); baris tanpa hari ada di akhir. */
function groupByDay<T extends { dayId?: string }>(p: EventPayload, rows: T[], t: Dictionary, locale: string) {
  const f = p.festival;
  if (!f) return [{ key: 'all', title: '', rows }];
  const known = new Set(f.days.map((d) => d.id));
  const groups = sortedDays(f)
    .map((d) => ({
      key: d.id,
      title: `${festivalDayLabel(f, d.id)} \u00b7 ${shortDate(d.date, locale)}${d.attended === false ? ` (${t.eventDetail.notAttended})` : ''}`,
      rows: rows.filter((r) => r.dayId === d.id),
    }))
    .filter((g) => g.rows.length > 0);
  const rest = rows.filter((r) => !r.dayId || !known.has(r.dayId));
  if (rest.length) groups.push({ key: 'none', title: groups.length ? t.eventDetail.dayUnspecified : '', rows: rest });
  return groups;
}

export default function EventDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { supabase, user, dek } = useSession();
  const { events, loading, reload } = useEvents();
  const { toast } = useToast();
  const { t, locale } = useLanguage();
  const [tab, setTab] = useState<(typeof TAB_IDS)[number]>('info');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  const record = events.find((e) => e.id === id);
  if (loading) return <Spinner label={t.eventDetail.loadingEvent} />;
  if (!record || !user || !dek) {
    return (
      <div className="flex max-w-md flex-col gap-3">
        <Alert tone="error">{t.eventDetail.notFound}</Alert>
        <Link prefetch href="/events" className="font-bold text-accent-fg">{t.eventDetail.backToMyEvents}</Link>
      </div>
    );
  }
  const p = record.payload;
  const totals = eventTotals(p);
  const cancelled = p.attendance === 'cancelled';

  async function duplicate() {
    if (!record || !user || !dek) return;
    setBusy(true);
    try {
      const newId = crypto.randomUUID();
      await saveEvent(supabase, dek, user.id, {
        id: newId, create: true,
        payload: { ...record.payload, name: `${record.payload.name} ${t.eventDetail.copySuffix}`.slice(0, 120) },
      });
      reload();
      toast(t.eventDetail.duplicated);
      router.push(`/events/${newId}/edit`);
    } catch {
      toast(t.eventDetail.duplicateFailed, 'error');
      setBusy(false);
    }
  }

  async function remove() {
    if (!record) return;
    setBusy(true);
    try {
      await deleteEvent(supabase, record.id);
      reload();
      toast(t.eventDetail.deleted);
      router.replace('/events');
    } catch {
      toast(t.eventDetail.deleteFailed, 'error');
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <Link prefetch href="/events" className="text-sm font-medium text-muted hover:text-fg">← {t.nav.myEvents}</Link>
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-4">
          <div>
            <p className="text-sm font-medium text-accent-fg">{categoryLabel(p.category)} · {attendanceLabel(p.attendance)}</p>
            <h1 className="text-3xl font-extrabold lg:text-4xl">{p.name}</h1>
            <p className="mt-1 text-muted">{formatEventDates(p)}{p.venue ? ` · ${p.venue}` : ''}{p.city ? `, ${p.city}` : ''}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link prefetch href={`/events/${record.id}/edit`} className="inline-flex h-11 items-center gap-2 rounded-xl border border-border bg-surface px-4 font-bold hover:bg-accent-soft"><Pencil size={16} aria-hidden /> {t.common.edit}</Link>
            <Button variant="secondary" disabled={busy} onClick={() => void duplicate()}><Copy size={16} aria-hidden /> {t.eventDetail.duplicate}</Button>
            <ShareEventButton eventId={record.id} payload={p} />
            <Button variant="ghost" disabled={busy} onClick={() => setConfirmDelete(true)}><Trash2 size={16} aria-hidden /> {t.common.delete}</Button>
          </div>
          {confirmDelete && (
            <Alert tone="warning">
              <p className="mb-3 font-medium">{t.eventDetail.deleteConfirm}</p>
              <div className="flex gap-2">
                <Button variant="danger" disabled={busy} onClick={() => void remove()}>{busy ? t.eventDetail.deleting : t.eventDetail.yesDelete}</Button>
                <Button variant="secondary" disabled={busy} onClick={() => setConfirmDelete(false)}>{t.common.cancel}</Button>
              </div>
            </Alert>
          )}
          {cancelled && (
            <Alert tone="warning">
              <p className="font-bold">{t.eventDetail.cancelledNotice}</p>
              {p.cancellation?.reason && <p>{p.cancellation.reason}</p>}
              <p className="mt-1">{refundLabel(p.cancellation?.refundStatus ?? 'pending')}{totals.refund > 0 ? ` · ${fill(t.eventDetail.refundReturned, { amount: formatIDR(totals.refund) })}` : ''}</p>
            </Alert>
          )}
          <p className="text-2xl font-bold">{formatIDR(totals.total)} <span className="text-sm font-normal text-muted">{cancelled ? t.eventDetail.lostMoneyTotal : t.eventDetail.totalSpending}</span></p>
        </div>
      </div>

      <div role="tablist" aria-label={t.eventDetail.detailLabel} className="flex gap-1 overflow-x-auto border-b border-border">
        {TAB_IDS.map((tabId) => (
          <button key={tabId} role="tab" id={`tab-${tabId}`} aria-selected={tab === tabId} aria-controls={`panel-${tabId}`} onClick={() => setTab(tabId)}
            className={`h-11 shrink-0 border-b-2 px-4 text-[15px] ${tab === tabId ? 'border-accent font-bold text-accent-fg' : 'border-transparent font-medium text-muted hover:text-fg'}`}>
            {{ info: t.eventDetail.tabInfo, rundown: t.eventDetail.tabRundown, setlist: t.eventDetail.tabSetlist, cost: t.eventDetail.tabCost }[tabId]}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'info' && (
          <Card>
            <dl className="flex flex-col gap-3">
              <Row label={t.eventDetail.date}>{formatEventDates(p)}</Row>
              {p.festival && (
                <Row label={t.eventDetail.days}>
                  <ul className="flex flex-col gap-1 font-normal">
                    {sortedDays(p.festival).map((d) => (
                      <li key={d.id}><span className="font-medium">{festivalDayLabel(p.festival!, d.id)}</span> · {formatDateLong(d.date)}{d.attended === false && <span className="ml-1.5 rounded-full border border-border px-2 py-0.5 text-xs text-muted">{t.eventDetail.notAttended}</span>}</li>
                    ))}
                  </ul>
                </Row>
              )}
              {p.festival && p.festival.stages.length > 0 && (
                <Row label={t.eventDetail.stage}><span className="flex flex-wrap gap-2">{p.festival.stages.map((x) => <span key={x.id} className="rounded-full border border-border px-3 py-1 text-sm">{x.name}</span>)}</span></Row>
              )}
              <Row label={t.eventDetail.venue}>{p.venue || '-'}</Row>
              {p.venueAddress && <Row label={t.eventDetail.address}><span className="font-normal">{p.venueAddress}</span></Row>}
              <Row label={t.eventDetail.city}>{p.city || '-'}</Row>
              <Row label={t.eventDetail.performer}>
                {p.performers.length === 0 ? '-' : (
                  <div className="flex flex-col gap-3">
                    {groupByDay(p, p.performers, t, locale).map((g) => (
                      <div key={g.key} className="flex flex-col gap-1.5">
                        {g.title && <p className="text-xs font-bold uppercase tracking-wide text-muted">{g.title}</p>}
                        <span className="flex flex-wrap gap-2">
                          {g.rows.map((x) => {
                            const watched = isPerformerWatched(p, x);
                            const stage = stageName(p.festival, x.stageId);
                            return (
                              <span key={x.id} className={`rounded-full px-3 py-1 text-sm ${watched ? 'bg-accent-soft text-accent-fg' : 'bg-border/50 text-muted line-through'}`}>
                                {x.name}{stage && <span className="ml-1.5 text-xs font-normal no-underline">· {stage}</span>}{!watched && <span className="ml-1.5 text-xs no-underline">({x.watched === false ? t.eventLabels.notWatched : t.eventDetail.dayNotAttended})</span>}
                              </span>
                            );
                          })}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </Row>
              <Row label={t.eventDetail.notes}><span className="whitespace-pre-wrap font-normal">{p.description || '-'}</span></Row>
            </dl>
          </Card>
        )}
        {tab === 'rundown' && (
          <Card>
            {p.rundown.length === 0 ? <p className="text-sm text-muted">{t.eventDetail.noRundown}</p> : (
              <div className="flex flex-col gap-5">
                {groupByDay(p, p.rundown, t, locale).map((g) => (
                  <div key={g.key} className="flex flex-col gap-3">
                    {g.title && <h2 className="text-sm font-bold">{g.title}</h2>}
                    <ol className="flex flex-col gap-3">
                      {g.rows.map((r) => {
                        const stage = stageName(p.festival, r.stageId);
                        return (
                          <li key={r.id} className="flex gap-4">
                            <span className="w-28 shrink-0 font-bold tabular-nums">{r.start}{r.end ? ` - ${r.end}` : ''}</span>
                            <span>
                              <span className="font-medium">{r.title}</span>
                              {stage && <span className="ml-2 rounded-full border border-border px-2 py-0.5 text-xs text-muted">{stage}</span>}
                              {r.note && <span className="block text-sm text-muted">{r.note}</span>}
                            </span>
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                ))}
              </div>
            )}
          </Card>
        )}
        {tab === 'setlist' && (
          <Card>
            {!p.hasSetlist || p.setlist.length === 0 ? <p className="text-sm text-muted">{t.eventDetail.noSetlist}</p> : (
              <ol className="flex flex-col gap-2">
                {[...p.setlist].sort((a, b) => a.order - b.order).map((s) => (
                  <li key={s.id} className="flex gap-3"><span className="w-6 shrink-0 text-right text-muted">{s.order}</span><span><span className="font-medium">{s.title}</span>{s.note && <span className="block text-sm text-muted">{s.note}</span>}</span></li>
                ))}
              </ol>
            )}
          </Card>
        )}
        {tab === 'cost' && (
          <div className="flex flex-col gap-4">
            <Card>
              <h2 className="mb-3 font-bold">{t.eventLabels.tickets} · {formatIDR(totals.tickets)}</h2>
              {p.tickets.length === 0 ? <p className="text-sm text-muted">{t.eventDetail.noTickets}</p> : (
                <ul className="flex flex-col divide-y divide-border text-sm">
                  {p.tickets.map((tk) => {
                    const c = ticketTotals(tk);
                    const pct = tk.priceBeforeTax > 0 && c.taxAmount > 0 ? ` (${Math.round((c.taxAmount / tk.priceBeforeTax) * 1000) / 10}%)` : '';
                    return (
                      <li key={tk.id} className="py-3 first:pt-0 last:pb-0">
                        <div className="flex items-start justify-between gap-3">
                          <p className="min-w-0 break-words font-bold">{ticketCategoryLabel(tk.name)}</p>
                          <p className="shrink-0 font-bold">{formatIDR(c.lineTotal)}</p>
                        </div>
                        <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 text-muted">
                          <dt>{t.eventDetail.purchasePeriod}</dt><dd className="text-right text-fg sm:text-left">{tk.period ? purchasePeriodLabel(tk.period) : '-'}</dd>
                          <dt>{t.eventDetail.ticketPrice}</dt><dd className="text-right text-fg sm:text-left">{formatIDR(tk.priceBeforeTax)}</dd>
                          <dt>{t.eventDetail.taxFees}</dt><dd className="text-right text-fg sm:text-left">{formatIDR(c.taxAmount)}{pct}</dd>
                        </dl>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
            <Card>
              <h2 className="mb-3 font-bold">{fill(t.eventDetail.accommodationHeading, { amount: formatIDR(totals.accommodation) })}</h2>
              {!p.hasAccommodation || p.expenses.length === 0 ? <p className="text-sm text-muted">{t.eventDetail.noAccommodation}</p> : (
                <ul className="flex flex-col gap-2 text-sm">
                  {p.expenses.map((x) => (
                    <li key={x.id} className="flex justify-between gap-3 border-t border-border pt-2 first:border-0 first:pt-0">
                      <span><span className="font-medium">{expenseCategoryLabel(x.category)}</span>{x.name && x.name !== x.category && <span className="text-muted"> · {x.name}</span>}{x.note && <span className="block text-muted">{x.note}</span>}</span>
                      <span className="font-bold">{formatIDR(x.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            {cancelled && (
              <Card>
                <h2 className="mb-3 font-bold">{fill(t.eventDetail.refundHeading, { amount: formatIDR(totals.refund) })}</h2>
                <dl className="flex flex-col gap-2 text-sm">
                  <div className="flex justify-between gap-3"><dt className="text-muted">{t.eventDetail.totalPaid}</dt><dd className="font-bold">{formatIDR(totals.gross)}</dd></div>
                  <div className="flex justify-between gap-3"><dt className="text-muted">{t.eventDetail.refundStatus}</dt><dd className="text-right font-bold">{refundLabel(p.cancellation?.refundStatus ?? 'pending')}</dd></div>
                  <div className="flex justify-between gap-3"><dt className="text-muted">{t.eventDetail.refunded}</dt><dd className="font-bold">{formatIDR(totals.refund)}</dd></div>
                </dl>
              </Card>
            )}
            <Card className="flex items-center justify-between"><span className="font-bold">{cancelled ? t.eventDetail.lostMoneyHeading : t.eventDetail.totalEventSpending}</span><span className="text-xl font-bold text-accent-fg">{formatIDR(totals.total)}</span></Card>
          </div>
        )}
      </div>
    </div>
  );
}
