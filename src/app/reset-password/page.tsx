'use client';
// src/app/reset-password/page.tsx - ganti password LOGIN (bukan passphrase Vault).
import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Alert, AuthCard, Button, Field, Spinner } from '@/components/ui';
import { useSession } from '@/components/providers/session-provider';
import { useLanguage } from '@/lib/i18n';
import { MIN_LOGIN_PASSWORD_LENGTH, isStrongLoginPassword } from '@/lib/password-policy';

export default function ResetPasswordPage() {
  const { supabase, status } = useSession();
  const { t } = useLanguage();
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!isStrongLoginPassword(password)) return setError(t.auth.passwordRules);
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      setBusy(false);
      return setError(error.code === 'weak_password' ? t.auth.passwordRejected : t.auth.resetFailed);
    }
    // Keamanan: setelah reset, cabut semua sesi lain (mis. milik orang yang sebelumnya mengetahui password lama).
    await supabase.auth.signOut({ scope: 'others' }).catch(() => {});
    router.replace('/dashboard');
  }

  if (status === 'loading') return <AuthCard title={t.auth.resetTitle}><Spinner /></AuthCard>;
  if (status === 'signed-out') {
    return (
      <AuthCard title={t.auth.invalidLinkTitle} footer={<Link prefetch href="/forgot-password" className="font-bold text-accent-fg">{t.auth.requestNewLink}</Link>}>
        <Alert tone="error">{t.auth.resetSessionMissing}</Alert>
      </AuthCard>
    );
  }
  return (
    <AuthCard title={t.auth.resetTitle} subtitle={t.auth.resetSubtitle}>
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        {error && <Alert tone="error">{error}</Alert>}
        <Field label={t.auth.newPassword} type="password" autoComplete="new-password" required minLength={MIN_LOGIN_PASSWORD_LENGTH} value={password} onChange={(e) => setPassword(e.target.value)} hint={t.auth.passwordRules} />
        <Button type="submit" disabled={busy}>{busy ? t.common.saving : t.auth.savePassword}</Button>
      </form>
    </AuthCard>
  );
}
