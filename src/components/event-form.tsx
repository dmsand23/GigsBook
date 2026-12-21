'use client';
// src/components/event-form.tsx - form tambah/edit event (satu komponen untuk keduanya).
import { useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { Alert, Button, Card, Input, Labeled, Select, Textarea } from '@/components/ui';
import { PerformerInput } from '@/components/performer-input';
import { PlaceInput } from '@/components/place-input';
import { useEvents } from '@/components/providers/events-provider';
import { useSession } from '@/components/providers/session-provider';
import { useToast } from '@/components/toast';
import { saveEvent, type EventRecord } from '@/lib/data/events';
import {
  addDays, blankDay, blankPerformer, blankRundown, blankStage, blankTicket, buildPayload, draftFromPayload, draftTotals, emptyDraft,
  parseRupiah, sortRundown, uid, type Draft,
} from '@/lib/event-draft';
import {
  DEFAULT_CATEGORIES, EXPENSE_CATEGORIES, PURCHASE_PERIODS, REFUND_STATUSES, RESALE_PERIOD,
  attendanceLabel, categoryLabel, eventPayloadSchema,
  expenseCategoryLabel, formatIDR, performerKey, purchasePeriodLabel, refundLabel,
} from '@/lib/schemas/event';
import { fill, useLanguage, type Dictionary } from '@/lib/i18n';

// Label bidang untuk pesan validasi; teksnya dari kamus bahasa website.
function fieldLabels(t: Dictionary): Record<string, string> {
  return {
    name: t.eventForm.eventName, date: t.eventForm.date, venue: t.eventForm.venue, venueAddress: t.eventForm.venueAddress,
    city: t.eventForm.city, category: t.eventForm.category, description: t.eventForm.note,
    festival: t.eventForm.fieldFestivalDays, cancellation: t.eventForm.fieldCancellation,
    tickets: t.eventLabels.tickets, performers: t.nav.performers, rundown: t.eventForm.fieldRundown,
    setlist: t.eventForm.setlistTitle, expenses: t.eventForm.fieldExpenses,
  };
}

function patchRow<T extends { id: string }>(rows: T[], id: string, patch: Partial<T>) {
  return rows.map((r) => (r.id === id ? { ...r, ...patch } : r));
}
function removeRow<T extends { id: string }>(rows: T[], id: string, blank: () => T) {
  const next = rows.filter((r) => r.id !== id);
  return next.length ? next : [blank()];
}
function move<T>(rows: T[], index: number, dir: -1 | 1) {
  const j = index + dir;
  if (j < 0 || j >= rows.length) return rows;
  const copy = [...rows];
  [copy[index], copy[j]] = [copy[j], copy[index]];
  return copy;
}

function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <Card className="flex flex-col gap-4 lg:gap-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{title}</h2>
        {action}
      </div>
      {children}
    </Card>
  );
}

function RemoveButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-accent-soft hover:text-red-600">
      <Trash2 size={18} aria-hidden />
    </button>
  );
}

export function EventForm({ record }: { record?: EventRecord }) {
  const router = useRouter();
  const { supabase, user, dek, meta, saveMeta } = useSession();
  const { events, reload } = useEvents();
  const { toast } = useToast();
  const { t, language, locale } = useLanguage();

  const [d, setD] = useState<Draft>(() =>
    record ? draftFromPayload(record.payload) : emptyDraft(new Date().toLocaleDateString('sv-SE')),
  );
  const [addingCategory, setAddingCategory] = useState(false);
  const [newCategory, setNewCategory] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const topRef = useRef<HTMLDivElement>(null);
  const addressFromPick = useRef(false); // true = alamat saat ini berasal dari hasil pencarian

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setD((prev) => ({ ...prev, [key]: value }));

  const registry = useMemo(() => {
    const map = new Map<string, string>();
    for (const e of events) for (const p of e.payload.performers) {
      const key = performerKey(p.name);
      if (!map.has(key)) map.set(key, p.name);
    }
    return map;
  }, [events]);
  const suggestions = useMemo(() => [...registry.values()].sort((a, b) => a.localeCompare(b)), [registry]);

  const categoryOptions = useMemo(() => {
    const all: string[] = [...DEFAULT_CATEGORIES, ...meta.customCategories];
    if (d.category && !all.includes(d.category)) all.push(d.category);
    return all;
  }, [meta.customCategories, d.category]);

  const totals = draftTotals(d);

  // ---- Mode festival ----
  const shortDate = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'short' });
  const dayOptions = useMemo(
    () => d.days.filter((x) => x.date).sort((a, b) => a.date.localeCompare(b.date)).map((x, i) => ({
      id: x.id,
      label: `${x.label.trim() || fill(t.eventLabels.day, { n: i + 1 })} \u00b7 ${shortDate(x.date)}${x.attended ? '' : t.eventForm.notAttendingSuffix}`,
    })),
    // shortDate mengikuti locale bahasa aktif
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [d.days, t, locale],
  );
  const stageOptions = useMemo(() => d.stages.filter((x) => x.name.trim()), [d.stages]);
  const dayOrder = dayOptions.map((x) => x.id);

  function toggleFestival(on: boolean) {
    setD((prev) => {
      const first = prev.days.map((x) => x.date).filter(Boolean).sort()[0];
      return {
        ...prev,
        festival: on,
        days: on && prev.days.length === 0 ? [blankDay(prev.date)] : prev.days,
        date: !on && first ? first : prev.date, // mematikan mode: tanggal event = hari pertama
      };
    });
  }
  function removeDay(id: string) {
    setD((prev) => ({
      ...prev,
      days: prev.days.filter((x) => x.id !== id),
      performers: prev.performers.map((x) => (x.dayId === id ? { ...x, dayId: '' } : x)),
      rundown: prev.rundown.map((x) => (x.dayId === id ? { ...x, dayId: '' } : x)),
    }));
  }
  function removeStage(id: string) {
    setD((prev) => ({
      ...prev,
      stages: prev.stages.filter((x) => x.id !== id),
      performers: prev.performers.map((x) => (x.stageId === id ? { ...x, stageId: '' } : x)),
      rundown: prev.rundown.map((x) => (x.stageId === id ? { ...x, stageId: '' } : x)),
    }));
  }
  /** Pilihan hari & stage untuk satu baris performer/rundown (hanya tampil di mode festival).
   *  showDay=false: baris sudah berada di bawah kelompok harinya, jadi hanya stage yang ditampilkan. */
  const whereSelects = (x: { dayId: string; stageId: string }, onChange: (patch: { dayId?: string; stageId?: string }) => void, name: string, showDay = true) => {
    if (!d.festival) return null;
    const stageSelect = (
      <Select aria-label={fill(t.eventForm.stageOfAria, { name })} value={x.stageId} onChange={(e) => onChange({ stageId: e.target.value })}>
        <option value="">{t.eventForm.stageNotChosen}</option>
        {stageOptions.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </Select>
    );
    if (!showDay) return stageOptions.length > 0 ? <div className="grid grid-cols-1 gap-2">{stageSelect}</div> : null;
    if (dayOptions.length === 0 && stageOptions.length === 0) return null;
    return (
      <div className="grid grid-cols-2 gap-2">
        <Select aria-label={fill(t.eventForm.dayOfAria, { name })} value={x.dayId} onChange={(e) => onChange({ dayId: e.target.value })}>
          <option value="">{t.eventForm.dayNotChosen}</option>
          {dayOptions.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </Select>
        {stageSelect}
      </div>
    );
  };

  // ---- Performer & rundown per hari (mode festival) ----
  // Jumlah kelompok hari otomatis mengikuti hari di kotak "Hari & stage festival".
  const byDay = d.festival && dayOptions.length > 0;
  const dayIdSet = new Set(dayOrder);
  const performerGroups = byDay
    ? [...dayOptions.map((o) => ({ id: o.id, title: o.label })), ...(d.performers.some((x) => !dayIdSet.has(x.dayId)) ? [{ id: '', title: t.eventForm.dayNotChosen }] : [])]
    : [];
  const rundownGroups = byDay
    ? [...dayOptions.map((o) => ({ id: o.id, title: o.label })), ...(d.rundown.some((x) => !dayIdSet.has(x.dayId)) ? [{ id: '', title: t.eventForm.dayNotChosen }] : [])]
    : [];
  const inGroup = (rowDayId: string, groupId: string) => (groupId ? rowDayId === groupId : !dayIdSet.has(rowDayId));
  const addPerformerTo = (dayId: string) => set('performers', [...d.performers, { ...blankPerformer(), dayId }]);
  const addRundownTo = (dayId: string) => set('rundown', [...d.rundown, { ...blankRundown(), dayId }]);
  const groupHeader = (title: string, addLabel: string, onAdd: () => void) => (
    <div className="flex items-center justify-between gap-2">
      <h3 className="min-w-0 break-words text-sm font-bold">{title}</h3>
      <Button variant="secondary" className="shrink-0" onClick={onAdd}><Plus size={16} aria-hidden /> {addLabel}</Button>
    </div>
  );

  const performerRow = (p: Draft['performers'][number], i: number, showDay: boolean) => (
    <div key={p.id} className="flex flex-col gap-2 rounded-xl border border-border p-3">
      <div className="flex items-center gap-2">
        <label className="flex h-11 w-9 shrink-0 cursor-pointer items-center justify-center" title={t.eventForm.watchedTitle}>
          <input type="checkbox" aria-label={fill(t.eventForm.watchedAria, { n: i + 1 })} className="h-5 w-5 accent-[var(--accent)]" checked={p.watched} onChange={(e) => set('performers', patchRow(d.performers, p.id, { watched: e.target.checked }))} />
        </label>
        <PerformerInput ariaLabel={fill(t.eventForm.performerAria, { n: i + 1 })} fallbackNames={suggestions} value={p.name} onChange={(name) => set('performers', patchRow(d.performers, p.id, { name }))} />
        <RemoveButton label={fill(t.eventForm.removePerformerAria, { n: i + 1 })} onClick={() => set('performers', d.performers.filter((x) => x.id !== p.id))} />
      </div>
      {whereSelects(p, (patch) => set('performers', patchRow(d.performers, p.id, patch)), fill(t.eventForm.performerN, { n: i + 1 }), showDay)}
    </div>
  );

  const rundownRow = (r: Draft['rundown'][number], i: number, showDay: boolean) => (
    <div key={r.id} className="flex flex-col gap-2 rounded-xl border border-border p-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_2fr]">
        <Input type="time" aria-label={fill(t.eventForm.startTimeAria, { n: i + 1 })} value={r.start} onChange={(e) => set('rundown', patchRow(d.rundown, r.id, { start: e.target.value }))} />
        <Input type="time" aria-label={fill(t.eventForm.endTimeAria, { n: i + 1 })} value={r.end} onChange={(e) => set('rundown', patchRow(d.rundown, r.id, { end: e.target.value }))} />
        <Input className="col-span-2 sm:col-span-1" aria-label={fill(t.eventForm.activityAria, { n: i + 1 })} placeholder={t.eventForm.activityPlaceholder} maxLength={120} value={r.title} onChange={(e) => set('rundown', patchRow(d.rundown, r.id, { title: e.target.value }))} />
      </div>
      {whereSelects(r, (patch) => set('rundown', patchRow(d.rundown, r.id, patch)), fill(t.eventForm.scheduleN, { n: i + 1 }), showDay)}
      <div className="flex gap-2">
        <Input aria-label={fill(t.eventForm.noteAria, { n: i + 1 })} placeholder={t.eventForm.noteOptionalPlaceholder} maxLength={300} value={r.note} onChange={(e) => set('rundown', patchRow(d.rundown, r.id, { note: e.target.value }))} />
        <RemoveButton label={fill(t.eventForm.removeScheduleAria, { n: i + 1 })} onClick={() => set('rundown', d.rundown.filter((x) => x.id !== r.id))} />
      </div>
    </div>
  );

  async function addCategory() {
    const name = newCategory.trim();
    if (!name) return;
    if (name.length > 40) return toast(t.eventForm.categoryNameTooLong, 'error');
    const existing = categoryOptions.find((c) => c.toLowerCase() === name.toLowerCase());
    try {
      if (!existing) await saveMeta({ customCategories: [...meta.customCategories, name] });
      set('category', existing ?? name);
      setNewCategory('');
      setAddingCategory(false);
    } catch {
      toast(t.eventForm.categorySaveFailed, 'error');
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!user || !dek) return;
    const parsed = eventPayloadSchema.safeParse(buildPayload(d, registry));
    if (!parsed.success) {
      const labels = parsed.error.issues.map((i) =>
        i.path[i.path.length - 1] === 'totalPaid'
          ? `${t.errors.totalLessThanTicketPrice}.`
          : fill(t.eventForm.invalidField, { field: fieldLabels(t)[String(i.path[0])] ?? t.eventForm.fieldFallback }),
      );
      setErrors([...new Set(labels)].slice(0, 5));
      topRef.current?.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    setErrors([]);
    setBusy(true);
    const eventId = record?.id ?? uid();
    try {
      await saveEvent(supabase, dek, user.id, { id: eventId, create: !record, payload: parsed.data });
      reload();
      toast(record ? t.eventForm.eventUpdated : t.eventForm.eventSaved);
      router.push(`/events/${eventId}`);
    } catch {
      setErrors([t.eventForm.saveFailedRetry]);
      setBusy(false);
      topRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }

  return (
    <form onSubmit={onSubmit} className="mx-auto flex max-w-4xl flex-col gap-6">
      <div ref={topRef}>
        <h1 className="text-3xl font-extrabold lg:text-4xl">{record ? t.eventForm.editEventTitle : t.eventForm.addEventTitle}</h1>
        <p className="mt-1 text-sm text-muted">{t.eventForm.encryptedNote}</p>
      </div>
      {errors.length > 0 && <Alert tone="error"><ul className="list-disc pl-5">{errors.map((m) => <li key={m}>{m}</li>)}</ul></Alert>}

      <Section title={t.eventForm.eventInfo}>
        <Labeled label={`${t.eventForm.eventName} *`}><Input required maxLength={120} value={d.name} onChange={(e) => set('name', e.target.value)} /></Labeled>
        <label className="flex items-start gap-3 rounded-xl border border-border p-3 text-[15px]">
          <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--accent)]" checked={d.festival} onChange={(e) => toggleFestival(e.target.checked)} />
          <span>
            <span className="font-semibold">{t.eventForm.festivalMode}</span>
            <span className="block text-xs text-muted">{t.eventForm.festivalModeHint}</span>
          </span>
        </label>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:gap-5">
          {!d.festival && <Labeled label={`${t.eventForm.date} *`}><Input type="date" required value={d.date} onChange={(e) => set('date', e.target.value)} /></Labeled>}
          <Labeled label={t.eventForm.attendanceStatus}>
            <Select value={d.attendance} onChange={(e) => set('attendance', e.target.value as Draft['attendance'])}>
              <option value="attended">{attendanceLabel('attended', language)}</option><option value="planned">{attendanceLabel('planned', language)}</option><option value="skipped">{attendanceLabel('skipped', language)}</option><option value="cancelled">{attendanceLabel('cancelled', language)}</option>
            </Select>
          </Labeled>
          <PlaceInput
            className="sm:col-span-2"
            label={t.eventForm.venueLabel}
            value={d.venue}
            onChange={(v) => {
              // Mengubah teks venue setelah memilih hasil pencarian membuat alamat hasil pilihan itu tidak berlaku lagi.
              const clearAddress = addressFromPick.current;
              addressFromPick.current = false;
              setD((prev) => ({ ...prev, venue: v, venueAddress: clearAddress ? '' : prev.venueAddress }));
            }}
            onPick={(pl) => {
              addressFromPick.current = true;
              setD((prev) => ({ ...prev, venue: pl.name, venueAddress: pl.address, city: pl.city || prev.city }));
            }}
            onManual={() => { addressFromPick.current = false; }}
          />
          <Labeled label={t.eventForm.venueAddressOptional} className="sm:col-span-2" hint={t.eventForm.venueAddressHint}>
            <Input maxLength={250} value={d.venueAddress} onChange={(e) => { addressFromPick.current = false; set('venueAddress', e.target.value); }} />
          </Labeled>
          <Labeled label={t.eventForm.city}><Input maxLength={80} value={d.city} onChange={(e) => set('city', e.target.value)} /></Labeled>
        </div>
        <div className="flex flex-col gap-2">
          <Labeled label={t.eventForm.category}>
            <Select value={d.category} onChange={(e) => set('category', e.target.value)}>
              {categoryOptions.map((c) => <option key={c} value={c}>{categoryLabel(c, language)}</option>)}
            </Select>
          </Labeled>
          {addingCategory ? (
            <div className="flex gap-2">
              <Input aria-label={t.eventForm.newCategoryNameAria} maxLength={40} placeholder={t.eventForm.newCategoryPlaceholder} value={newCategory} onChange={(e) => setNewCategory(e.target.value)} />
              <Button variant="secondary" onClick={() => void addCategory()}>{t.common.add}</Button>
              <Button variant="ghost" onClick={() => setAddingCategory(false)}>{t.common.cancel}</Button>
            </div>
          ) : (
            <button type="button" onClick={() => setAddingCategory(true)} className="self-start text-sm font-bold text-accent-fg">{t.eventForm.addCategoryButton}</button>
          )}
        </div>
        <Labeled label={t.eventForm.personalNote}><Textarea maxLength={2000} value={d.description} onChange={(e) => set('description', e.target.value)} /></Labeled>
      </Section>

      {d.attendance === 'cancelled' && (
        <Section title={attendanceLabel('cancelled', language)}>
          <Alert tone="warning">{t.eventForm.cancelledWarning}</Alert>
          <Labeled label={t.eventForm.cancelReasonLabel}><Input maxLength={300} placeholder={t.eventForm.cancelReasonPlaceholder} value={d.cancelReason} onChange={(e) => set('cancelReason', e.target.value)} /></Labeled>
          <Labeled label={t.eventForm.refundStatusLabel}>
            <Select value={d.refundStatus} onChange={(e) => set('refundStatus', e.target.value as Draft['refundStatus'])}>
              {REFUND_STATUSES.map((r) => <option key={r} value={r}>{refundLabel(r, language)}</option>)}
            </Select>
          </Labeled>
          {d.refundStatus === 'partial' && (
            <Labeled label={t.eventForm.refundAmountLabel} hint={t.eventForm.refundAmountHint}>
              <Input inputMode="numeric" placeholder={t.eventForm.amountPlaceholder} value={d.refundAmount} onChange={(e) => set('refundAmount', e.target.value)} />
            </Labeled>
          )}
          <p className="text-sm text-muted">
            {t.eventForm.paidLabel} <b className="text-fg">{formatIDR(totals.gross, language)}</b> · {t.eventForm.refundedLabel} <b className="text-fg">{formatIDR(totals.refund, language)}</b> · {t.eventForm.lostMoneyLabel} <b className="text-accent-fg">{formatIDR(totals.total, language)}</b>
            {d.refundStatus === 'full' && <span className="block text-xs">{t.eventForm.refundFullNote}</span>}
          </p>
        </Section>
      )}

      {d.festival && (
        <Section title={t.eventForm.festivalSectionTitle}>
          <div className="flex flex-col gap-3">
            <h3 className="text-sm font-bold">{t.eventForm.daysHeading}</h3>
            {d.days.map((x, i) => (
              <div key={x.id} className="flex flex-col gap-2 rounded-xl border border-border p-3">
                <div className="grid grid-cols-[1fr_auto] items-center gap-2 sm:grid-cols-[1fr_1fr_auto_auto]">
                  <Input className="order-1" type="date" required aria-label={fill(t.eventForm.dayDateAria, { n: i + 1 })} value={x.date} onChange={(e) => set('days', patchRow(d.days, x.id, { date: e.target.value }))} />
                  <label className="order-2 flex h-full min-h-11 items-center gap-2 rounded-xl border border-border px-3 text-sm sm:order-3">
                    <input type="checkbox" className="h-5 w-5 accent-[var(--accent)]" checked={x.attended} onChange={(e) => set('days', patchRow(d.days, x.id, { attended: e.target.checked }))} />
                    {t.eventForm.attendedShort}
                  </label>
                  <Input className="order-3 col-span-2 sm:order-2 sm:col-span-1" aria-label={fill(t.eventForm.dayLabelAria, { n: i + 1 })} placeholder={t.eventForm.dayLabelPlaceholder} maxLength={40} value={x.label} onChange={(e) => set('days', patchRow(d.days, x.id, { label: e.target.value }))} />
                  {d.days.length > 1 && <div className="order-4"><RemoveButton label={fill(t.eventForm.removeDayAria, { n: i + 1 })} onClick={() => removeDay(x.id)} /></div>}
                </div>
              </div>
            ))}
            <Button variant="secondary" className="self-start" onClick={() => {
              const last = d.days.map((x) => x.date).filter(Boolean).sort().pop();
              set('days', [...d.days, blankDay(last ? addDays(last, 1) : d.date)]);
            }}><Plus size={16} aria-hidden /> {t.eventForm.addDay}</Button>
          </div>
          <div className="flex flex-col gap-3">
            <h3 className="text-sm font-bold">{t.eventForm.stagesHeading} <span className="font-normal text-muted">{t.eventForm.optionalSuffix}</span></h3>
            {d.stages.length === 0 && <p className="text-xs text-muted">{t.eventForm.stagesHint}</p>}
            {d.stages.map((x, i) => (
              <div key={x.id} className="flex gap-2">
                <Input aria-label={fill(t.eventForm.stageNameAria, { n: i + 1 })} placeholder={t.eventForm.stageNamePlaceholder} maxLength={60} value={x.name} onChange={(e) => set('stages', patchRow(d.stages, x.id, { name: e.target.value }))} />
                <RemoveButton label={fill(t.eventForm.removeStageAria, { n: i + 1 })} onClick={() => removeStage(x.id)} />
              </div>
            ))}
            <Button variant="secondary" className="self-start" onClick={() => set('stages', [...d.stages, blankStage()])}><Plus size={16} aria-hidden /> {t.eventForm.addStage}</Button>
          </div>
        </Section>
      )}

      <Section title={t.eventLabels.tickets}>
        <p className="text-xs text-muted">{t.eventForm.ticketHelpChoose}<b>{t.eventForm.purchasePeriodTerm}</b>{t.eventForm.ticketHelpPeriodDesc}<b>{t.eventForm.ticketCategoryTerm}</b>{t.eventForm.ticketHelpCategoryDesc}<b>{t.eventForm.totalPriceTerm}</b>{t.eventForm.ticketHelpTotalDesc}</p>
        {d.tickets.map((tk, i) => {
          const price = parseRupiah(tk.price);
          const total = tk.total.trim() ? parseRupiah(tk.total) : price;
          const fee = total - price;
          const tooLow = total < price;
          const pct = price > 0 && fee > 0 ? Math.round((fee / price) * 1000) / 10 : 0;
          return (
            <div key={tk.id} className="flex flex-col gap-2 rounded-xl border border-border p-3">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1.2fr_1.2fr_1fr_1fr]">
                <Select aria-label={fill(t.eventForm.purchasePeriodAria, { n: i + 1 })} value={tk.period} onChange={(e) => set('tickets', patchRow(d.tickets, tk.id, { period: e.target.value }))}>
                  <option value="" disabled hidden>{t.eventForm.purchasePeriodTerm}</option>
                  {PURCHASE_PERIODS.map((x) => <option key={x} value={x}>{purchasePeriodLabel(x, language)}</option>)}
                  {tk.period && !(PURCHASE_PERIODS as readonly string[]).includes(tk.period) && <option value={tk.period}>{purchasePeriodLabel(tk.period, language)}</option>}
                </Select>
                <Input aria-label={fill(t.eventForm.ticketCategoryAria, { n: i + 1 })} placeholder={t.eventForm.ticketCategoryPlaceholder} maxLength={60} value={tk.name} onChange={(e) => set('tickets', patchRow(d.tickets, tk.id, { name: e.target.value }))} />
                <Input aria-label={fill(t.eventForm.ticketPriceAria, { n: i + 1 })} inputMode="numeric" placeholder={t.eventForm.ticketPricePlaceholder} value={tk.price} onChange={(e) => set('tickets', patchRow(d.tickets, tk.id, { price: e.target.value }))} />
                <Input aria-label={fill(t.eventForm.totalPriceAria, { n: i + 1 })} inputMode="numeric" placeholder={t.eventForm.totalPricePlaceholder} value={tk.total} onChange={(e) => set('tickets', patchRow(d.tickets, tk.id, { total: e.target.value }))} />
              </div>
              {tk.period === RESALE_PERIOD && <p className="text-xs text-muted">{t.eventForm.resaleHint}</p>}
              <div className="flex items-center justify-between gap-2">
                {tooLow ? (
                  <p role="alert" className="text-xs text-red-600 dark:text-red-400">{t.errors.totalLessThanTicketPrice}.</p>
                ) : (
                  <p className="text-xs text-muted">{t.eventForm.autoTaxFeeLabel} <b className="text-fg">{formatIDR(fee, language)}</b>{pct > 0 ? ` (${pct}%)` : ''} · {t.eventForm.totalLabel} <b className="text-fg">{formatIDR(total, language)}</b></p>
                )}
                {d.tickets.length > 1 && <RemoveButton label={fill(t.eventForm.removeTicketAria, { n: i + 1 })} onClick={() => set('tickets', removeRow(d.tickets, tk.id, blankTicket))} />}
              </div>
            </div>
          );
        })}
      </Section>

      <Section title={t.nav.performers} action={!byDay && d.performers.length === 0 ? <Button variant="secondary" onClick={() => set('performers', [...d.performers, blankPerformer()])}><Plus size={16} aria-hidden /> {t.eventForm.addPerformer}</Button> : undefined}>
        {d.performers.length === 0 && <p className="text-sm text-muted">{t.eventForm.noPerformers}</p>}
        {d.performers.length > 0 && <p className="text-xs text-muted">{t.eventForm.watchedHint}</p>}
        {byDay ? (
          performerGroups.map((g) => (
            <div key={g.id || 'none'} className="flex flex-col gap-2">
              {groupHeader(g.title, t.eventForm.addPerformer, () => addPerformerTo(g.id))}
              {d.performers.map((p, i) => (inGroup(p.dayId, g.id) ? performerRow(p, i, g.id === '') : null))}
            </div>
          ))
        ) : (
          <>
            {d.performers.map((p, i) => performerRow(p, i, true))}
            {d.performers.length > 0 && <Button variant="secondary" className="self-start" onClick={() => set('performers', [...d.performers, blankPerformer()])}><Plus size={16} aria-hidden /> {t.eventForm.addPerformer}</Button>}
          </>
        )}
      </Section>

      <Section title={t.eventForm.rundownTitle} action={!byDay && d.rundown.length === 0 ? <Button variant="secondary" onClick={() => set('rundown', [...d.rundown, blankRundown()])}><Plus size={16} aria-hidden /> {t.eventForm.addSchedule}</Button> : undefined}>
        <p className="text-xs text-muted">{d.festival ? t.eventForm.rundownHelpFestival : t.eventForm.rundownHelp}</p>
        {byDay ? (
          rundownGroups.map((g) => (
            <div key={g.id || 'none'} className="flex flex-col gap-2">
              {groupHeader(g.title, t.eventForm.addSchedule, () => addRundownTo(g.id))}
              {d.rundown.map((r, i) => (inGroup(r.dayId, g.id) ? rundownRow(r, i, g.id === '') : null))}
            </div>
          ))
        ) : (
          <>
            {d.rundown.map((r, i) => rundownRow(r, i, true))}
            {d.rundown.length > 0 && <Button variant="secondary" className="self-start" onClick={() => set('rundown', [...d.rundown, blankRundown()])}><Plus size={16} aria-hidden /> {t.eventForm.addSchedule}</Button>}
          </>
        )}
        {d.rundown.length > 1 && <Button variant="ghost" className="self-start" onClick={() => set('rundown', sortRundown(d.rundown, dayOrder))}>{d.festival ? t.eventForm.sortByDayAndTime : t.eventForm.sortByTime}</Button>}
      </Section>

      <Section title={t.eventForm.setlistTitle}>
        <label className="flex items-center gap-3 text-[15px]">
          <input type="checkbox" className="h-5 w-5 accent-[var(--accent)]" checked={d.hasSetlist} onChange={(e) => set('hasSetlist', e.target.checked)} />
          {t.eventForm.fillSetlist}
        </label>
        {d.hasSetlist && (
          <>
            {d.setlist.map((s, i) => (
              <div key={s.id} className="flex items-center gap-2">
                <span className="w-6 shrink-0 text-right text-sm text-muted">{i + 1}</span>
                <Input aria-label={fill(t.eventForm.songAria, { n: i + 1 })} placeholder={t.eventForm.songPlaceholder} maxLength={120} value={s.title} onChange={(e) => set('setlist', patchRow(d.setlist, s.id, { title: e.target.value }))} />
                <Input className="hidden sm:block" aria-label={fill(t.eventForm.songNoteAria, { n: i + 1 })} placeholder={t.eventForm.notePlaceholder} maxLength={300} value={s.note} onChange={(e) => set('setlist', patchRow(d.setlist, s.id, { note: e.target.value }))} />
                <button type="button" aria-label={fill(t.eventForm.moveSongUpAria, { n: i + 1 })} onClick={() => set('setlist', move(d.setlist, i, -1))} className="flex h-11 w-9 shrink-0 items-center justify-center text-muted hover:text-fg"><ArrowUp size={16} aria-hidden /></button>
                <button type="button" aria-label={fill(t.eventForm.moveSongDownAria, { n: i + 1 })} onClick={() => set('setlist', move(d.setlist, i, 1))} className="flex h-11 w-9 shrink-0 items-center justify-center text-muted hover:text-fg"><ArrowDown size={16} aria-hidden /></button>
                <RemoveButton label={fill(t.eventForm.removeSongAria, { n: i + 1 })} onClick={() => set('setlist', d.setlist.filter((x) => x.id !== s.id))} />
              </div>
            ))}
            <Button variant="secondary" className="self-start" onClick={() => set('setlist', [...d.setlist, { id: uid(), title: '', note: '' }])}><Plus size={16} aria-hidden /> {t.eventForm.addSong}</Button>
            <p className="text-xs text-muted">{t.eventForm.setlistOptionalHint}</p>
          </>
        )}
      </Section>

      <Section title={t.eventForm.accommodationSection}>
        <label className="flex items-center gap-3 text-[15px]">
          <input type="checkbox" className="h-5 w-5 accent-[var(--accent)]" checked={d.hasAccommodation} onChange={(e) => set('hasAccommodation', e.target.checked)} />
          {t.eventForm.recordAccommodation}
        </label>
        {d.hasAccommodation && (
          <>
            {d.expenses.map((x, i) => (
              <div key={x.id} className="flex flex-col gap-2 rounded-xl border border-border p-3">
                <div className="grid grid-cols-2 gap-2">
                  <Select aria-label={fill(t.eventForm.expenseCategoryAria, { n: i + 1 })} value={x.category} onChange={(e) => set('expenses', patchRow(d.expenses, x.id, { category: e.target.value }))}>
                    {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{expenseCategoryLabel(c, language)}</option>)}
                  </Select>
                  <Input aria-label={fill(t.eventForm.expenseAmountAria, { n: i + 1 })} inputMode="numeric" placeholder={t.eventForm.amountPlaceholder} value={x.amount} onChange={(e) => set('expenses', patchRow(d.expenses, x.id, { amount: e.target.value }))} />
                </div>
                <div className="flex gap-2">
                  <Input aria-label={fill(t.eventForm.expenseNoteAria, { n: i + 1 })} placeholder={t.eventForm.noteOptionalPlaceholder} maxLength={300} value={x.note} onChange={(e) => set('expenses', patchRow(d.expenses, x.id, { note: e.target.value }))} />
                  <RemoveButton label={fill(t.eventForm.removeExpenseAria, { n: i + 1 })} onClick={() => set('expenses', d.expenses.filter((y) => y.id !== x.id))} />
                </div>
              </div>
            ))}
            <Button variant="secondary" className="self-start" onClick={() => set('expenses', [...d.expenses, { id: uid(), category: EXPENSE_CATEGORIES[0], amount: '', note: '' }])}><Plus size={16} aria-hidden /> {t.eventForm.addExpense}</Button>
          </>
        )}
      </Section>

      <div className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-4 sm:flex-row sm:items-center sm:justify-between lg:px-6">
        <dl className={`grid gap-4 text-sm ${d.attendance === 'cancelled' ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'}`}>
          <div><dt className="text-muted">{t.eventLabels.tickets}</dt><dd className="font-bold">{formatIDR(totals.tickets, language)}</dd></div>
          <div><dt className="text-muted">{t.eventForm.accommodationLabel}</dt><dd className="font-bold">{formatIDR(totals.accommodation, language)}</dd></div>
          {d.attendance === 'cancelled' && <div><dt className="text-muted">{t.eventForm.refundLabel}</dt><dd className="font-bold">{formatIDR(totals.refund, language)}</dd></div>}
          <div><dt className="text-muted">{d.attendance === 'cancelled' ? t.eventForm.lostMoneyLabel : t.eventForm.totalLabel}</dt><dd className="font-bold text-accent-fg">{formatIDR(totals.total, language)}</dd></div>
        </dl>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={() => router.back()} disabled={busy}>{t.common.cancel}</Button>
          <Button type="submit" disabled={busy}>{busy ? t.common.saving : t.common.save}</Button>
        </div>
      </div>
    </form>
  );
}
