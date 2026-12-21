'use client';
// src/app/(auth)/login/page.tsx
import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Alert, AuthCard, Button, Field } from '@/components/ui';
import { useSession } from '@/components/providers/session-provider';
import { useLanguage } from '@/lib/i18n';

export default function LoginPage() {
  const { supabase } = useSession();
  const { t } = useLanguage();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) {
      setError(
        error.message.toLowerCase().includes('not confirmed')
          ? t.auth.emailNotConfirmed
          : t.auth.wrongCredentials,
      );
      setBusy(false);
      return;
    }
    router.replace('/dashboard');
  }

  return (
    <AuthCard
      title={t.auth.loginTitle}
      subtitle={t.auth.loginSubtitle}
      footer={<>{t.auth.noAccount} <Link prefetch href="/register" className="font-bold text-accent-fg">{t.auth.register}</Link></>}
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        {error && <Alert tone="error">{error}</Alert>}
        <Field label={t.common.email} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <Field label={t.auth.password} type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        <Button type="submit" disabled={busy}>{busy ? t.auth.processing : t.auth.loginTitle}</Button>
        <Link prefetch href="/forgot-password" className="text-center text-sm text-muted hover:text-fg">{t.auth.forgotPassword}</Link>
      </form>
    </AuthCard>
  );
}
