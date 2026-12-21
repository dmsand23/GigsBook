'use client';
// src/app/(app)/performers/page.tsx - daftar performer + jumlah ditonton (otomatis dari event).
import Link from 'next/link';
import { useMemo, useState, type ReactNode } from 'react';
import { CalendarDays, ChevronDown, ChevronRight, Crown, Mic2, Search, Ticket } from 'lucide-react';
import { useEvents } from '@/components/providers/events-provider';
import { Card, Input, Spinner } from '@/components/ui';
import { PerformerPhoto } from '@/components/performer-avatar';
import { formatDateLong } from '@/lib/schemas/event';
import { fill, useLanguage } from '@/lib/i18n';
import { computePerformers } from '@/lib/stats';

// Pasangan warna avatar. Dipilih deterministik dari nama, jadi tiap performer selalu sama warnanya.
const AVATARS = [
  'linear-gradient(135deg,#5b3fe0,#8b5cf6)',
  'linear-gradient(135deg,#2a5bd7,#0ea5c6)',
  'linear-gradient(135deg,#1b7f55,#10a37f)',
  'linear-gradient(135deg,#c2410c,#ea580c)',
  'linear-gradient(135deg,#be185d,#ec4899)',
  'linear-gradient(135deg,#7c3aed,#db2777)',
];

function hash(text: string) {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return h;
}

function initials(name: string) {
  const words = name.replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  const letters = words.length === 1 ? words[0].slice(0, 2) : words[0][0] + words[1][0];
  return letters.toUpperCase();
}

function Avatar({ name, top }: { name: string; top: boolean }) {
  return (
    <span className="relative shrink-0">
      <span
        aria-hidden
        className="relative flex h-12 w-12 items-center justify-center overflow-hidden rounded-full text-[15px] font-extrabold tracking-tight text-white shadow-sm ring-2 ring-surface"
        style={{ background: AVATARS[hash(name.toLowerCase()) % AVATARS.length] }}
      >
        {initials(name)}
        <PerformerPhoto name={name} />
      </span>
      {top && (
        <span aria-hidden className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-amber-400 text-amber-950 ring-2 ring-surface">
          <Crown size={11} strokeWidth={2.5} />
        </span>
      )}
    </span>
  );
}

function StatTile({ icon, value, label }: { icon: ReactNode; value: number; label: string }) {
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-3.5 shadow-sm">
      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent-soft text-accent">{icon}</span>
      <div>
        <p className="text-2xl font-extrabold leading-none tracking-tight">{value}</p>
        <p className="mt-1 truncate text-xs font-medium text-muted">{label}</p>
      </div>
    </div>
  );
}

export default function PerformersPage() {
  const { t } = useLanguage();
  const { events, loading } = useEvents();
  const [query, setQuery] = useState('');
  const all = useMemo(() => computePerformers(events), [events]);
  const list = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle ? all.filter((p) => p.name.toLowerCase().includes(needle)) : all;
  }, [all, query]);
  const max = all[0]?.count ?? 0;
  const totals = useMemo(() => {
    const eventIds = new Set<string>();
    let watches = 0;
    for (const p of all) {
      watches += p.count;
      for (const e of p.events) eventIds.add(e.id);
    }
    return { watches, events: eventIds.size };
  }, [all]);

  if (loading) return <Spinner label={t.common.decrypting} />;
  return (
    <div className="flex max-w-4xl flex-col gap-5 lg:gap-6">
      <div>
        <h1 className="text-3xl font-extrabold lg:text-4xl">{t.nav.performers}</h1>
        <p className="mt-1 text-sm text-muted">{fill(t.pages.performersSubtitle, { count: all.length })}</p>
      </div>

      {all.length > 0 && (
        <section className="grid grid-cols-3 gap-3">
          <StatTile icon={<Mic2 size={16} />} value={all.length} label={t.performers.statPerformers} />
          <StatTile icon={<Ticket size={16} />} value={totals.watches} label={t.performers.statWatches} />
          <StatTile icon={<CalendarDays size={16} />} value={totals.events} label={t.performers.statEvents} />
        </section>
      )}

      <div className="relative">
        <Search size={17} aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
        <Input aria-label={t.performers.searchLabel} placeholder={t.performers.searchPlaceholder} className="rounded-2xl pl-10 shadow-sm" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>

      {all.length === 0 ? (
        <Card className="py-10 text-center text-sm text-muted">{t.performers.noPerformers}</Card>
      ) : list.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted">{t.performers.noMatching}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {list.map((p, i) => {
            const isTop = max > 1 && p.count === max;
            return (
              <li key={p.key} className="page-enter" style={{ animationDelay: `${Math.min(i, 10) * 35}ms` }}>
                <details className="group overflow-hidden rounded-2xl border border-border bg-surface shadow-sm transition hover:border-accent/40 hover:shadow-md open:border-accent/50 open:shadow-md">
                  <summary className="flex min-h-[4.5rem] cursor-pointer list-none items-center gap-3.5 px-4 py-3.5 focus-visible:outline-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
                    <Avatar name={p.name} top={isTop} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[17px] font-bold leading-tight">{p.name}</span>
                      <span className="mt-0.5 block truncate text-xs text-muted">
                        {isTop ? <span className="font-semibold text-accent-fg">{t.performers.favorite} · </span> : null}
                        {fill(t.performers.lastSeen, { date: formatDateLong(p.events[0].date) })}
                      </span>
                      <span aria-hidden className="mt-2 block h-1.5 overflow-hidden rounded-full bg-accent-soft">
                        <span className="accent-gradient block h-full rounded-full" style={{ width: `${Math.max(12, (p.count / max) * 100)}%` }} />
                      </span>
                    </span>
                    <span className={`shrink-0 rounded-full px-3 py-1 text-sm font-bold ${isTop ? 'accent-gradient accent-glow text-white' : 'bg-accent-soft text-accent-fg'}`}>
                      {fill(t.performers.times, { count: p.count })}
                    </span>
                    <ChevronDown size={18} aria-hidden className="shrink-0 text-muted transition-transform duration-200 group-open:rotate-180" />
                  </summary>
                  <ul className="flex flex-col gap-2 border-t border-border bg-bg/60 px-3 py-3 text-sm">
                    {p.events.map((e) => (
                      <li key={e.id}>
                        <Link href={`/events/${e.id}`} className="group/row flex items-center gap-3 rounded-xl border border-border bg-surface px-3.5 py-2.5 transition hover:border-accent/40 hover:bg-accent-soft active:scale-[0.99]">
                          <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent"><CalendarDays size={15} /></span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-semibold">{e.name}</span>
                            <span className="block text-xs text-muted">{formatDateLong(e.date)}</span>
                          </span>
                          <ChevronRight size={16} aria-hidden className="shrink-0 text-muted transition-transform group-hover/row:translate-x-0.5" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
