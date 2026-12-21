'use client';
// src/components/settings/profile-section.tsx
import { useState, type FormEvent } from 'react';
import { Button, Card, Field } from '@/components/ui';
import { useSession } from '@/components/providers/session-provider';
import { useToast } from '@/components/toast';
import { useLanguage } from '@/lib/i18n';

export function ProfileSection() {
  const { user, displayName, saveDisplayName } = useSession();
  const { t } = useLanguage();
  const { toast } = useToast();
  const [name, setName] = useState(displayName);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await saveDisplayName(name);
      toast(t.profile.saved);
    } catch {
      toast(t.profile.saveError, 'error');
    }
    setBusy(false);
  }

  return (
    <Card>
      <h2 className="mb-4 text-lg font-bold">{t.profile.title}</h2>
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <Field label={t.common.name} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        <Field label={t.common.email} value={user?.email ?? ''} readOnly hint={t.profile.emailHint} />
        <Button type="submit" className="self-start" disabled={busy || name.trim() === displayName}>{busy ? t.common.saving : t.common.save}</Button>
      </form>
    </Card>
  );
}
