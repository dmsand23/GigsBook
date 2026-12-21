'use client';
// src/components/settings/public-profile-section.tsx - username, profil publik, dan kontrol berbagi kehadiran.
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Copy, ExternalLink } from 'lucide-react';
import { Alert, Button, Card, Field, Spinner } from '@/components/ui';
import { useEvents } from '@/components/providers/events-provider';
import { useSession } from '@/components/providers/session-provider';
import { useToast } from '@/components/toast';
import {
  UsernameTakenError, deleteMyPublicProfile, getMyPublicProfile, isUsernameAvailable, listSharedEventIds,
  saveMyPublicProfile, shareAllEvents, unshareAllEvents, type MyPublicProfile,
} from '@/lib/data/public';
import { buildPublicSnapshot, normalizeUsername, validateUsername } from '@/lib/public-profile';
import { fill, useLanguage } from '@/lib/i18n';

type Avail = 'idle' | 'checking' | 'ok' | 'taken' | 'error';

export function PublicProfileSection() {
  const { supabase, user, displayName } = useSession();
  const { events, reload } = useEvents();
  const { t } = useLanguage();
  const { toast } = useToast();
  const userId = user?.id ?? null;

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [mine, setMine] = useState<MyPublicProfile | null>(null);
  const [sharedIds, setSharedIds] = useState<Set<string>>(new Set());
  const [username, setUsername] = useState('');
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [agree, setAgree] = useState(false);
  const [avail, setAvail] = useState<Avail>('idle');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const refresh = useCallback(async () => {
    if (!userId) return;
    try {
      const [p, ids] = await Promise.all([getMyPublicProfile(supabase, userId), listSharedEventIds(supabase)]);
      setMine(p);
      setSharedIds(ids);
      setUsername(p?.username ?? '');
      setName(p ? p.displayName : displayName);
      setBio(p?.bio ?? '');
      setLoadError(false);
    } catch {
      setLoadError(true);
    }
    setLoading(false);
  }, [supabase, userId, displayName]);

  useEffect(() => { void refresh(); }, [refresh]);

  const normalized = normalizeUsername(username);
  const formatError = username ? validateUsername(normalized) : null;
  const unchanged = mine !== null && normalized === mine.username;

  // Cek ketersediaan (ditunda agar tidak memukul server di tiap ketikan).
  useEffect(() => {
    if (!username || formatError || unchanged) { setAvail('idle'); return; }
    setAvail('checking');
    let active = true;
    const t = setTimeout(() => {
      isUsernameAvailable(supabase, normalized)
        .then((ok) => { if (active) setAvail(ok ? 'ok' : 'taken'); })
        .catch(() => { if (active) setAvail('error'); });
    }, 400);
    return () => { active = false; clearTimeout(t); };
  }, [supabase, username, normalized, formatError, unchanged]);

  const shareable = events.filter((e) => buildPublicSnapshot(e.payload) !== null);
  const profileUrl = mine && typeof window !== 'undefined' ? `${window.location.origin}/u/${mine.username}` : '';

  async function onSave(e: FormEvent) {
    e.preventDefault();
    if (!userId) return;
    if (formatError) return;
    if (!mine && !agree) return;
    setBusy(true);
    try {
      await saveMyPublicProfile(supabase, userId, { username: normalized, displayName: name, bio, isPublic: mine?.isPublic ?? true }, mine !== null);
      toast(mine ? t.settingsPublicProfile.saved : t.settingsPublicProfile.created);
      await refresh();
    } catch (err) {
      if (err instanceof UsernameTakenError) { setAvail('taken'); toast(t.errors.usernameTaken, 'error'); }
      else toast(t.settingsPublicProfile.saveError, 'error');
    }
    setBusy(false);
  }

  async function run(action: () => Promise<unknown>, ok: string) {
    setBusy(true);
    try {
      await action();
      toast(ok);
      await refresh();
    } catch {
      toast(t.settingsPublicProfile.genericError, 'error');
    }
    setBusy(false);
  }

  async function copyLink() {
    try { await navigator.clipboard.writeText(profileUrl); toast(t.settingsPublicProfile.linkCopied); } catch { toast(t.settingsPublicProfile.copyError, 'error'); }
  }

  if (loading) return <Card><Spinner label={t.settingsPublicProfile.loading} /></Card>;
  if (loadError) {
    return (
      <Card>
        <h2 className="mb-3 text-lg font-bold">{t.settingsPublicProfile.title}</h2>
        <Alert tone="error">{t.settingsPublicProfile.loadErrorBefore}<code>0002_public_profiles.sql</code>{t.settingsPublicProfile.loadErrorAfter}</Alert>
        <Button variant="secondary" className="mt-3" onClick={() => { setLoading(true); void refresh(); }}>{t.settingsPublicProfile.retry}</Button>
      </Card>
    );
  }

  const usernameHint = username && !formatError
    ? avail === 'checking' ? t.settingsPublicProfile.usernameChecking
      : avail === 'ok' ? t.settingsPublicProfile.usernameAvailable
        : avail === 'error' ? t.settingsPublicProfile.usernameCheckError
          : undefined
    : t.settingsPublicProfile.usernameHint;
  const usernameError = formatError ?? (avail === 'taken' ? t.settingsPublicProfile.usernameTaken : undefined);

  return (
    <Card>
      <h2 className="mb-1 text-lg font-bold">{t.settingsPublicProfile.title}</h2>
      <p className="mb-4 text-sm text-muted">
        {t.settingsPublicProfile.description}<b>{t.settingsPublicProfile.descriptionBold}</b>
      </p>

      <form onSubmit={onSave} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Field
            label={t.settingsPublicProfile.username} value={username} maxLength={25} autoCapitalize="none" autoCorrect="off" spellCheck={false}
            placeholder="@username" onChange={(e) => setUsername(e.target.value)} hint={usernameHint} error={usernameError}
          />
        </div>
        <Field label={t.settingsPublicProfile.displayName} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} hint={t.settingsPublicProfile.displayNameHint} />
        <Field label={t.settingsPublicProfile.bio} maxLength={160} value={bio} onChange={(e) => setBio(e.target.value)} hint={t.settingsPublicProfile.bioHint} />

        {mine && !unchanged && <Alert tone="warning">{t.settingsPublicProfile.changeUsernameWarning}</Alert>}
        {!mine && (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            <span>{t.settingsPublicProfile.agreeBefore}<b>{t.settingsPublicProfile.agreeBold}</b>{t.settingsPublicProfile.agreeAfter}</span>
          </label>
        )}
        <Button
          type="submit" className="self-start"
          disabled={busy || !username || !!formatError || avail === 'taken' || avail === 'checking' || (!mine && !agree)
            || (mine !== null && unchanged && name.trim() === mine.displayName && bio.trim() === mine.bio)}
        >
          {busy ? t.common.saving : mine ? t.common.save : t.settingsPublicProfile.createButton}
        </Button>
      </form>

      {mine && (
        <div className="mt-6 flex flex-col gap-5 border-t border-border pt-5">
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">{t.settingsPublicProfile.yourLink}</p>
            <div className="flex flex-wrap items-center gap-2">
              <code className="min-w-0 flex-1 break-all rounded-xl border border-border bg-bg px-3 py-2 text-sm">{profileUrl}</code>
              <Button variant="secondary" onClick={() => void copyLink()}><Copy size={16} aria-hidden /> {t.settingsPublicProfile.copy}</Button>
              <a href={`/u/${mine.username}`} target="_blank" rel="noopener" className="inline-flex h-11 items-center gap-2 rounded-xl border border-border bg-surface px-4 text-[15px] font-semibold hover:bg-accent-soft">
                <ExternalLink size={16} aria-hidden /> {t.settingsPublicProfile.open}
              </a>
            </div>
            {!mine.isPublic && <Alert tone="warning">{t.settingsPublicProfile.hiddenWarning}</Alert>}
            <Button
              variant="secondary" className="self-start" disabled={busy}
              onClick={() => void run(() => saveMyPublicProfile(supabase, userId!, { ...mine, isPublic: !mine.isPublic }, true), mine.isPublic ? t.settingsPublicProfile.hidden : t.settingsPublicProfile.shown)}
            >
              {mine.isPublic ? t.settingsPublicProfile.hideButton : t.settingsPublicProfile.showButton}
            </Button>
          </div>

          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">{t.settingsPublicProfile.sharedTitle}</p>
            <p className="text-sm text-muted">
              {fill(t.settingsPublicProfile.sharedCount, { shared: sharedIds.size, total: shareable.length })}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary" disabled={busy || shareable.length === 0}
                onClick={() => void run(async () => { await shareAllEvents(supabase, userId!, shareable); reload(); }, t.settingsPublicProfile.shareAllDone)}
              >
                {t.settingsPublicProfile.shareAll}
              </Button>
              <Button variant="ghost" disabled={busy || sharedIds.size === 0} onClick={() => void run(() => unshareAllEvents(supabase, userId!), t.settingsPublicProfile.unshareAllDone)}>
                {t.settingsPublicProfile.unshareAll}
              </Button>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">{t.settingsPublicProfile.deleteTitle}</p>
            {!confirmDelete ? (
              <Button variant="ghost" className="self-start" disabled={busy} onClick={() => setConfirmDelete(true)}>{t.settingsPublicProfile.deleteTitle}</Button>
            ) : (
              <Alert tone="warning">
                <p className="mb-3 font-medium">{t.settingsPublicProfile.deleteConfirm}</p>
                <div className="flex gap-2">
                  <Button variant="danger" disabled={busy} onClick={() => void run(async () => { await deleteMyPublicProfile(supabase, userId!); setConfirmDelete(false); setAgree(false); }, t.settingsPublicProfile.deleted)}>{t.settingsPublicProfile.deleteYes}</Button>
                  <Button variant="secondary" disabled={busy} onClick={() => setConfirmDelete(false)}>{t.common.cancel}</Button>
                </div>
              </Alert>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
