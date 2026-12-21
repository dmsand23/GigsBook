'use client';
// src/app/(auth)/register/page.tsx
import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Alert, AuthCard, Button, Field } from '@/components/ui';
import { useSession } from '@/components/providers/session-provider';
import { useLanguage } from '@/lib/i18n';
import { emailLimitMessage } from '@/lib/auth-errors';
import { MIN_LOGIN_PASSWORD_LENGTH, isStrongLoginPassword } from '@/lib/password-policy';

export default function RegisterPage() {
  const { supabase } = useSession();
  const { t } = useLanguage();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!isStrongLoginPassword(password)) return setError(t.auth.passwordRules);
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { display_name: name.trim().slice(0, 60) },
        emailRedirectTo: `${location.origin}/auth/callback`,
      },
    });
    setBusy(false);
    if (error) return setError(error.code === 'weak_password' ? t.auth.passwordRejected : emailLimitMessage(error, t) ?? t.auth.registerFailed);
    setSent(true);
  }

  if (sent) {
    return (
      <AuthCard title={t.auth.checkEmail} footer={<Link prefetch href="/login" className="font-bold text-accent-fg">{t.auth.backToLogin}</Link>}>
        <Alert tone="success">
          {t.auth.verificationSentPrefix}<b>{email}</b>{t.auth.verificationSentSuffix}
        </Alert>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title={t.auth.createAccount}
      subtitle={t.auth.registerSubtitle}
      footer={<>{t.auth.haveAccount} <Link prefetch href="/login" className="font-bold text-accent-fg">{t.auth.loginTitle}</Link></>}
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        {error && <Alert tone="error">{error}</Alert>}
        <Field label={t.common.name} autoComplete="name" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        <Field label={t.common.email} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <Field label={t.auth.loginPassword} type="password" autoComplete="new-password" required minLength={MIN_LOGIN_PASSWORD_LENGTH} value={password} onChange={(e) => setPassword(e.target.value)} hint={t.auth.loginPasswordHint} />
        <Button type="submit" disabled={busy}>{busy ? t.auth.processing : t.auth.register}</Button>
      </form>
    </AuthCard>
  );
}
