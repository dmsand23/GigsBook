'use client';
// src/components/performer-input.tsx - kolom nama performer dengan autocomplete dari Google Sheets (via /api/performers).
// Ketik (min. 2 huruf) -> debounce -> saran. Selalu ada baris "gunakan sebagai nama manual", jadi nama yang tidak ada
// di database tetap bisa dipakai (teks yang diketik langsung menjadi nilai; memilih saran hanya mengisi nama baku).
// Bila layanan gagal, saran dari riwayat performer milik pengguna sendiri dipakai sebagai cadangan.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { PencilLine } from 'lucide-react';
import { Input } from '@/components/ui';
import { PerformerAvatar } from '@/components/performer-avatar';
import { useSession } from '@/components/providers/session-provider';
import { fill, useLanguage } from '@/lib/i18n';

const MIN_CHARS = 2;
const DEBOUNCE_MS = 250;
const LOCAL_LIMIT = 8;

interface Suggestion { id: string; name: string; alias: string; hasPhoto: boolean }
type Status = 'idle' | 'loading' | 'ready' | 'error';

interface Props {
  value: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  /** Riwayat nama performer pengguna; hanya dipakai bila database performer tidak bisa dimuat. */
  fallbackNames?: string[];
}

export function PerformerInput({ value, onChange, ariaLabel, fallbackNames = [] }: Props) {
  const uid = useId();
  const listId = `${uid}-list`;
  const { supabase } = useSession();
  const { t } = useLanguage();
  const [items, setItems] = useState<Suggestion[]>([]);
  const [status, setStatus] = useState<Status>('idle');
  const [errorMsg, setErrorMsg] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  // Teks yang sudah dipilih/dikonfirmasi (termasuk nilai awal saat form edit dibuka): tidak dicari ulang.
  const settled = useRef<string | null>(value.trim() || null);

  const query = value.trim();
  const searchable = query.length >= MIN_CHARS && query !== settled.current;

  useEffect(() => {
    if (!searchable) { setItems([]); setStatus('idle'); return; }
    const ctrl = new AbortController();
    setStatus('loading');
    const timer = setTimeout(async () => {
      try {
        const { data } = await supabase.auth.getSession();
        const token = data.session?.access_token;
        if (!token) throw new Error(t.performerInput.sessionMissing);
        const res = await fetch(`/api/performers?q=${encodeURIComponent(query)}`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: ctrl.signal,
          cache: 'no-store',
        });
        const body = (await res.json().catch(() => null)) as { results?: { id: string; name: string; alias?: string; hasPhoto?: boolean }[]; message?: string } | null;
        if (!res.ok) throw new Error(body?.message ?? t.performerInput.searchFailedHelper);
        setItems((body?.results ?? []).map((r) => ({ id: r.id, name: r.name, alias: r.alias ?? '', hasPhoto: !!r.hasPhoto })));
        setActive(-1);
        setStatus('ready');
      } catch (err) {
        if ((err as { name?: string }).name === 'AbortError') return;
        setItems([]);
        setErrorMsg(err instanceof Error ? err.message : t.performerInput.searchFailedHelper);
        setStatus('error');
      }
    }, DEBOUNCE_MS);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [query, searchable, supabase, t]);

  // Cadangan lokal (hanya saat error): cocokkan riwayat milik pengguna sendiri.
  const local = useMemo<Suggestion[]>(() => {
    if (status !== 'error') return [];
    const q = query.toLocaleLowerCase('id-ID');
    return fallbackNames.filter((n) => n.toLocaleLowerCase('id-ID').includes(q)).slice(0, LOCAL_LIMIT)
      .map((n) => ({ id: `local:${n}`, name: n, alias: '', hasPhoto: false }));
  }, [status, fallbackNames, query]);

  const shown = status === 'error' ? local : items;
  const manualIndex = shown.length; // baris terakhir = nama manual
  const showList = open && searchable;

  function choose(s: Suggestion) {
    settled.current = s.name.trim();
    onChange(s.name);
    setOpen(false);
    setItems([]);
    setStatus('idle');
  }
  function chooseManual() {
    settled.current = query;
    setOpen(false);
    setStatus('idle');
  }
  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Escape') { setOpen(false); return; }
    if (!showList) return;
    const total = shown.length + 1;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => (a + 1) % total); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => (a <= 0 ? total - 1 : a - 1)); }
    else if (e.key === 'Enter' && active >= 0) {
      e.preventDefault();
      if (active === manualIndex) chooseManual(); else choose(shown[active]);
    }
  }

  return (
    <div className="relative flex min-w-0 flex-1 items-center gap-2">
      <PerformerAvatar name={value.trim()} size={36} debounceMs={500} />
      <div className="relative min-w-0 flex-1">
      <Input
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
        maxLength={80}
        className="w-full pr-10"
        value={value}
        onChange={(e) => { settled.current = null; onChange(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
      />
      {status === 'loading' && (
        <span role="status" aria-label={t.performerInput.searchingAria} className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin rounded-full border-2 border-border border-t-accent" />
      )}
      {showList && (
        <ul
          id={listId}
          role="listbox"
          aria-label={t.performerInput.suggestionsAria}
          // mousedown + preventDefault: input tidak kehilangan fokus, sehingga klik/tap pada pilihan tetap terbaca.
          onMouseDown={(e) => e.preventDefault()}
          className="absolute left-0 right-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded-xl border border-border bg-surface shadow-lg"
        >
          {status === 'loading' && items.length === 0 && (
            <li role="presentation" className="px-3 py-3 text-sm text-muted">{t.performerInput.searching}</li>
          )}
          {status === 'error' && <li role="presentation" className="px-3 py-3 text-sm text-red-700 dark:text-red-400">{errorMsg}</li>}
          {status === 'ready' && items.length === 0 && (
            <li role="presentation" className="px-3 py-3 text-sm text-muted">{fill(t.performerInput.noMatchForQuery, { query })}</li>
          )}
          {shown.map((s, i) => (
            <li
              key={s.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onClick={() => choose(s)}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-pointer items-start gap-3 px-3 py-2.5 ${i === active ? 'bg-accent-soft' : ''}`}
            >
              <PerformerAvatar name={s.name} size={32} enabled={s.hasPhoto} />
              <span className="min-w-0">
                <span className="block truncate font-medium">{s.name}</span>
                {s.alias && <span className="block truncate text-xs text-muted">{s.alias}</span>}
              </span>
            </li>
          ))}
          <li
            id={`${listId}-${manualIndex}`}
            role="option"
            aria-selected={active === manualIndex}
            onClick={chooseManual}
            onMouseEnter={() => setActive(manualIndex)}
            className={`flex cursor-pointer items-center gap-3 border-t border-border px-3 py-3 text-sm ${active === manualIndex ? 'bg-accent-soft' : ''}`}
          >
            <PencilLine size={16} aria-hidden className="shrink-0 text-muted" />
            <span className="min-w-0 truncate">{t.performerInput.useManualPrefix}<b className="font-semibold">{query}</b>{t.performerInput.useManualSuffix}</span>
          </li>
        </ul>
      )}
      </div>
    </div>
  );
}
