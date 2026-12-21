'use client';
// src/components/charts.tsx - grafik ringan tanpa library (CSS + SVG), dengan alternatif teks untuk pembaca layar.
import { formatIDR } from '@/lib/schemas/event';
import { fill, useLanguage } from '@/lib/i18n';
import { currentLocale } from '@/lib/i18n/dictionaries';

export const PALETTE = ['#5b3fe0', '#1f9d8b', '#e8833a', '#c2557f', '#2a5bd7', '#8a8a2e', '#6b7280', '#b83a73'];

export function formatCompactIDR(n: number) {
  if (n === 0) return 'Rp0';
  return 'Rp' + new Intl.NumberFormat(currentLocale(), { notation: 'compact', maximumFractionDigits: 1 }).format(n);
}

export function BarList({ items, format = String }: { items: { label: string; value: number }[]; format?: (n: number) => string }) {
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <ul className="flex flex-col gap-3 text-sm">
      {items.map((i) => (
        <li key={i.label}>
          <div className="mb-1 flex justify-between gap-3"><span className="min-w-0 break-words">{i.label}</span><span className="shrink-0 font-bold">{format(i.value)}</span></div>
          <div className="h-2 rounded bg-accent-soft" role="presentation"><div className="h-2 rounded bg-accent" style={{ width: `${(i.value / max) * 100}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}

export function ColumnChart({ items, ariaLabel }: { items: { label: string; value: number }[]; ariaLabel: string }) {
  const { language } = useLanguage(); // render ulang saat bahasa website diganti (format angka/tanggal)
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <div>
      <div role="img" aria-label={ariaLabel} className="flex h-48 items-end gap-1 sm:gap-2">
        {items.map((i) => (
          <div key={i.label} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`${i.label}: ${formatIDR(i.value, language)}`}>
            <span className="text-[10px] font-medium text-muted">{i.value ? formatCompactIDR(i.value) : ''}</span>
            <div className="w-full rounded-t bg-accent" style={{ height: `${(i.value / max) * 80}%`, minHeight: i.value ? 4 : 0 }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-1 sm:gap-2" aria-hidden>
        {items.map((i) => <span key={i.label} className="min-w-0 flex-1 text-center text-[10px] text-muted sm:text-xs">{i.label}</span>)}
      </div>
      <table className="sr-only">
        <caption>{ariaLabel}</caption>
        <tbody>{items.map((i) => <tr key={i.label}><th scope="row">{i.label}</th><td>{formatIDR(i.value, language)}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

export function DonutChart({ items, centerLabel }: { items: { label: string; value: number }[]; centerLabel: string }) {
  const { t } = useLanguage();
  const total = items.reduce((s, i) => s + i.value, 0) || 1;
  const ends = items.reduce<number[]>((arr, i) => [...arr, (arr.length ? arr[arr.length - 1] : 0) + i.value], []);
  const stops = items.map((_, idx) => {
    const from = idx === 0 ? 0 : (ends[idx - 1] / total) * 100;
    return `${PALETTE[idx % PALETTE.length]} ${from}% ${(ends[idx] / total) * 100}%`;
  });
  return (
    <div className="flex flex-wrap items-center gap-6">
      <div role="img" aria-label={fill(t.charts.proportionAria, { items: items.map((i) => `${i.label} ${i.value}`).join(', ') })} className="flex h-40 w-40 shrink-0 items-center justify-center rounded-full" style={{ background: `conic-gradient(${stops.join(',')})` }}>
        <div className="flex h-24 w-24 flex-col items-center justify-center rounded-full bg-surface">
          <span className="text-2xl font-bold">{items.reduce((s, i) => s + i.value, 0)}</span>
          <span className="text-[11px] text-muted">{centerLabel}</span>
        </div>
      </div>
      <ul className="flex min-w-[10rem] flex-1 flex-col gap-2 text-sm">
        {items.map((i, idx) => (
          <li key={i.label} className="flex items-center justify-between gap-3">
            <span className="flex min-w-0 items-center gap-2"><span aria-hidden className="h-3 w-3 shrink-0 rounded" style={{ background: PALETTE[idx % PALETTE.length] }} /><span className="break-words">{i.label}</span></span>
            <span className="shrink-0 font-bold">{i.value} · {((i.value / total) * 100).toFixed(0)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
