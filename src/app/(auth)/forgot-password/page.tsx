'use client';
// src/app/(auth)/forgot-password/page.tsx
import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Alert, AuthCard, Button, Field } from '@/components/ui';
import { useSession } from '@/components/providers/session-provider';
import { useLanguage } from '@/lib/i18n';
import { emailLimitMessage } from '@/lib/auth-errors';

export default function ForgotPasswordPage() {
  const { supabase } = useSession();
  const { t } = useLanguage();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${location.origin}/auth/callback?next=/reset-password`,
    });
    setBusy(false);
    // Batas pengiriman email tidak membocorkan apa pun soal akun, jadi aman diberitahukan; galat lain tetap disamarkan.
    const limited = emailLimitMessage(resetError, t);
    if (limited) return setError(limited);
    setSent(true); // pesan selalu sama agar tidak membocorkan email mana yang terdaftar
  }

  return (
    <AuthCard
      title={t.auth.forgotTitle}
      subtitle={t.auth.forgotSubtitle}
      footer={<Link prefetch href="/login" className="font-bold text-accent-fg">{t.auth.backToLogin}</Link>}
    >
      {sent ? (
        <Alert tone="success">{t.auth.resetSent}</Alert>
      ) : (
        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          {error && <Alert tone="error">{error}</Alert>}
          <Field label={t.common.email} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <Button type="submit" disabled={busy}>{busy ? t.auth.sending : t.auth.sendResetLink}</Button>
        </form>
      )}
      <Alert tone="warning">
        {t.auth.resetWarningBefore}<b>{t.auth.resetWarningBold}</b>{t.auth.resetWarningAfter}
      </Alert>
    </AuthCard>
  );
}
