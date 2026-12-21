'use client';
// src/components/providers/events-provider.tsx
// Memuat + mendekripsi semua event sekali, lalu dibagikan ke semua halaman (statistik dihitung dari sini).
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useSession } from './session-provider';
import { listEvents, type EventRecord } from '@/lib/data/events';
import { useLanguage } from '@/lib/i18n';

interface EventsValue {
  events: EventRecord[];
  loading: boolean;
  error: string | null;
  /** Jumlah baris yang gagal didekripsi/divalidasi (mis. data rusak). */
  failed: number;
  /** Muat ulang dari server (panggil setelah menyimpan/menghapus event). */
  reload: () => void;
}

const EventsContext = createContext<EventsValue | null>(null);

export function EventsProvider({ children }: { children: ReactNode }) {
  const { supabase, user, dek } = useSession();
  const { t } = useLanguage();
  const userId = user?.id ?? null;
  const [state, setState] = useState<{ events: EventRecord[]; failed: number; loading: boolean; loadFailed: boolean }>({
    events: [], failed: 0, loading: true, loadFailed: false,
  });

  const [version, setVersion] = useState(0);
  const reload = useCallback(() => {
    setState((s) => ({ ...s, loading: true }));
    setVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    if (!userId || !dek) return;
    let active = true;
    listEvents(supabase, dek, userId)
      .then(({ events, failed }) => {
        if (active) setState({ events, failed, loading: false, loadFailed: false });
      })
      .catch(() => {
        if (active) setState((s) => ({ ...s, loading: false, loadFailed: true }));
      });
    return () => {
      active = false;
    };
  }, [supabase, userId, dek, version]);

  const value = useMemo<EventsValue>(
    () => ({ events: state.events, failed: state.failed, loading: state.loading, error: state.loadFailed ? t.errors.loadEventsFailed : null, reload }),
    [state, reload, t],
  );
  return <EventsContext.Provider value={value}>{children}</EventsContext.Provider>;
}

export function useEvents() {
  const ctx = useContext(EventsContext);
  if (!ctx) throw new Error('useEvents harus dipakai di dalam EventsProvider');
  return ctx;
}
