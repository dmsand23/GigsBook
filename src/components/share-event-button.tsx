'use client';
// src/components/share-event-button.tsx - bagikan / hentikan berbagi satu event ke profil publik (tanpa biaya).
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Globe, GlobeLock } from 'lucide-react';
import { Button } from '@/components/ui';
import { useSession } from '@/components/providers/session-provider';
import { useToast } from '@/components/toast';
import { getMyPublicProfile, listSharedEventIds, setEventShared } from '@/lib/data/public';
import { buildPublicSnapshot } from '@/lib/public-profile';
import type { EventPayload } from '@/lib/schemas/event';
import { fill, useLanguage } from '@/lib/i18n';

export function ShareEventButton({ eventId, payload }: { eventId: string; payload: EventPayload }) {
  const { supabase, user } = useSession();
  const { toast } = useToast();
  const { t } = useLanguage();
  const userId = user?.id ?? null;
  const [state, setState] = useState<{ username: string | null; shared: boolean } | 'loading' | 'error'>('loading');
  const [busy, setBusy] = useState(false);
  const shareable = buildPublicSnapshot(payload) !== null;

  useEffect(() => {
    if (!userId) return;
    let active = true;
    Promise.all([getMyPublicProfile(supabase, userId), listSharedEventIds(supabase)])
      .then(([p, ids]) => { if (active) setState({ username: p?.username ?? null, shared: ids.has(eventId) }); })
      .catch(() => { if (active) setState('error'); });
    return () => { active = false; };
  }, [supabase, userId, eventId]);

  if (state === 'loading' || state === 'error') return null; // fitur opsional: jangan ganggu halaman bila gagal

  if (!state.username) {
    return <Link prefetch href="/settings/public-profile" className="inline-flex h-11 items-center gap-2 rounded-xl border border-border bg-surface px-4 font-bold hover:bg-accent-soft"><Globe size={16} aria-hidden /> {t.share.createUsername}</Link>;
  }
  if (!shareable && !state.shared) {
    return <p className="inline-flex h-11 items-center text-sm text-muted">{t.share.onlyAttended}</p>;
  }

  async function toggle() {
    if (!userId || typeof state === 'string') return;
    const next = !state.shared;
    setBusy(true);
    try {
      const ok = await setEventShared(supabase, userId, eventId, payload, next);
      if (!ok) { toast(t.share.cannotShare, 'error'); }
      else {
        setState({ username: state.username, shared: next });
        toast(next ? fill(t.share.sharedAt, { username: state.username ?? '' }) : t.share.stoppedSharing);
      }
    } catch {
      toast(t.share.shareFailed, 'error');
    }
    setBusy(false);
  }

  return (
    <Button variant="secondary" disabled={busy} onClick={() => void toggle()} title={t.share.shareTitle}>
      {state.shared ? <><GlobeLock size={16} aria-hidden /> {t.share.stopSharing}</> : <><Globe size={16} aria-hidden /> {t.share.sharePublic}</>}
    </Button>
  );
}
