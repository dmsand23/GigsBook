'use client';
// src/components/place-input.tsx - kolom lokasi dengan saran otomatis dari pencarian nyata.
// Alur: ketik (min. 3 huruf) -> tunggu sebentar (debounce) -> GET /api/places (server meneruskan ke Google Places
// bila GOOGLE_MAPS_API_KEY diisi, selain itu ke Photon/OpenStreetMap) -> daftar pilihan (nama + alamat).
// Selalu ada opsi "gunakan sebagai lokasi manual" sehingga pengguna tidak pernah terblokir.
import { useEffect, useId, useRef, useState } from 'react';
import { MapPin, PencilLine } from 'lucide-react';
import { Input } from '@/components/ui';
import { useSession } from '@/components/providers/session-provider';
import { fill, useLanguage } from '@/lib/i18n';

const MIN_CHARS = 3;
const DEBOUNCE_MS = 350;

export interface PickedPlace { name: string; city: string; address: string }
interface Suggestion extends PickedPlace { id: string }
type Status = 'idle' | 'loading' | 'ready' | 'error';

interface Props {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Dipanggil saat pengguna memilih salah satu hasil pencarian. */
  onPick: (place: PickedPlace) => void;
  /** Dipanggil saat pengguna memilih "gunakan sebagai lokasi manual". */
  onManual?: (name: string) => void;
  className?: string;
}

export function PlaceInput({ label, value, onChange, onPick, onManual, className = '' }: Props) {
  const uid = useId();
  const inputId = `${uid}-input`;
  const listId = `${uid}-list`;
  const { supabase } = useSession();
  const { t } = useLanguage();
  const [items, setItems] = useState<Suggestion[]>([]);
  const [status, setStatus] = useState<Status>('idle');
  const [errorMsg, setErrorMsg] = useState('');
  const [provider, setProvider] = useState<'google' | 'photon' | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  // Teks yang sudah dipilih/dikonfirmasi: jangan dicari ulang (termasuk nilai awal saat form edit dibuka).
  const settled = useRef<string | null>(value.trim() || null);

  const query = value.trim();
  const searchable = query.length >= MIN_CHARS && query !== settled.current;

  useEffect(() => {
    if (!searchable) {
      setItems([]);
      setStatus('idle');
      return;
    }
    const ctrl = new AbortController();
    setStatus('loading');
    const timer = setTimeout(async () => {
      try {
        const { data } = await supabase.auth.getSession();
        const token = data.session?.access_token;
        if (!token) throw new Error(t.placeInput.sessionMissing);
        const res = await fetch(`/api/places?q=${encodeURIComponent(query)}`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: ctrl.signal,
          cache: 'no-store',
        });
        const body = (await res.json().catch(() => null)) as
          | { results?: Suggestion[]; provider?: 'google' | 'photon' | null; message?: string }
          | null;
        if (!res.ok) throw new Error(body?.message ?? fill(t.placeInput.searchFailedStatus, { status: res.status }));
        setItems(
          (body?.results ?? []).map((r) => ({
            id: r.id, name: r.name, city: r.city ?? '', address: r.address ?? '',
          })),
        );
        setProvider(body?.provider ?? null);
        setActive(-1);
        setStatus('ready');
      } catch (err) {
        if ((err as { name?: string }).name === 'AbortError') return;
        setItems([]);
        setErrorMsg(err instanceof Error ? err.message : t.placeInput.searchFailed);
        setStatus('error');
      }
    }, DEBOUNCE_MS);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [query, searchable, supabase, t]);

  const manualIndex = items.length; // baris terakhir = lokasi manual
  const showList = open && searchable;

  function choose(s: Suggestion) {
    settled.current = s.name.trim();
    onPick({ name: s.name, city: s.city, address: s.address });
    setOpen(false);
    setItems([]);
    setStatus('idle');
  }
  function chooseManual() {
    settled.current = query;
    onManual?.(query);
    setOpen(false);
    setStatus('idle');
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Escape') { setOpen(false); return; }
    if (!showList) return;
    const total = items.length + 1;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => (a + 1) % total); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => (a <= 0 ? total - 1 : a - 1)); }
    else if (e.key === 'Enter' && active >= 0) {
      e.preventDefault();
      if (active === manualIndex) chooseManual(); else choose(items[active]);
    }
  }

  const helper =
    status === 'loading' ? t.placeInput.searching
    : status === 'error' ? t.placeInput.searchFailedHelper
    : status === 'ready' && items.length === 0 ? t.placeInput.noMatchHelper
    : query.length > 0 && query.length < MIN_CHARS ? fill(t.placeInput.typeMinChars, { min: MIN_CHARS })
    : t.placeInput.typeToSearch;

  return (
    <div className={`relative flex flex-col gap-1.5 ${className}`}>
      <label htmlFor={inputId} className="text-sm font-medium">{label}</label>
      <div className="relative">
        <Input
          id={inputId}
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
          maxLength={120}
          className="pr-10"
          value={value}
          onChange={(e) => { settled.current = null; onChange(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
        />
        {status === 'loading' && (
          <span role="status" aria-label={t.placeInput.searchingAria} className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin rounded-full border-2 border-border border-t-accent" />
        )}
      </div>

      {showList && (
        <ul
          id={listId}
          role="listbox"
          aria-label={t.placeInput.suggestionsAria}
          // mousedown + preventDefault: input tidak kehilangan fokus, sehingga klik/tap pada pilihan tetap terbaca.
          onMouseDown={(e) => e.preventDefault()}
          className="absolute left-0 right-0 top-full z-30 mt-1 max-h-80 overflow-y-auto rounded-xl border border-border bg-surface shadow-lg"
        >
          {status === 'loading' && items.length === 0 && (
            <li role="presentation" className="px-3 py-3 text-sm text-muted">{t.placeInput.searching}</li>
          )}
          {status === 'error' && <li role="presentation" className="px-3 py-3 text-sm text-red-700 dark:text-red-400">{errorMsg}</li>}
          {status === 'ready' && items.length === 0 && (
            <li role="presentation" className="px-3 py-3 text-sm text-muted">{fill(t.placeInput.noMatchForQuery, { query })}</li>
          )}
          {items.map((s, i) => (
            <li
              key={s.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onClick={() => choose(s)}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-pointer items-start gap-3 px-3 py-2.5 ${i === active ? 'bg-accent-soft' : ''}`}
            >
              <MapPin size={16} aria-hidden className="mt-1 shrink-0 text-muted" />
              <span className="min-w-0">
                <span className="block truncate font-medium">{s.name}</span>
                {s.address && <span className="block truncate text-xs text-muted">{s.address}</span>}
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
            <span className="min-w-0 truncate">{t.placeInput.useManualPrefix}<b className="font-semibold">{query}</b>{t.placeInput.useManualSuffix}</span>
          </li>
          {provider && (
            <li role="presentation" className="border-t border-border px-3 py-1.5 text-[11px] text-muted">
              {provider === 'google' ? 'Powered by Google' : '© OpenStreetMap contributors via Photon'}
            </li>
          )}
        </ul>
      )}
      <p className="text-xs text-muted" aria-live="polite">{helper}</p>
    </div>
  );
}
