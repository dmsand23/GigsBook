'use client';
// src/components/settings/password-section.tsx - ganti password LOGIN (bukan passphrase Vault).
// Ada dua jalur: tahu password lama (ganti langsung) atau lupa (kirim tautan reset ke email akun,
// lalu lanjut di /auth/callback -> /reset-password). Halaman /forgot-password tidak bisa dipakai saat
// sudah login (layout auth mengalihkan ke dashboard), jadi jalur "lupa" disediakan di sini.
import { useState, type FormEvent } from 'react';
import { Alert, Button, Card, Field } from '@/components/ui';
import { useSession } from '@/components/providers/session-provider';
import { useToast } from '@/components/toast';
import { fill, useLanguage } from '@/lib/i18n';
import { useCooldown } from '@/lib/use-cooldown';
import { classifyEmailLimit, emailLimitMessage } from '@/lib/auth-errors';
import { MIN_LOGIN_PASSWORD_LENGTH, isStrongLoginPassword } from '@/lib/password-policy';

const RESET_COOLDOWN_SECONDS = 60; // jeda antar permintaan; Supabase juga punya batas per pengguna sendiri

export function PasswordSection() {
  const { supabase, user } = useSession();
  const { t } = useLanguage();
  const { toast } = useToast();
  const email = user?.email ?? '';
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const { remaining, start: startCooldown } = useCooldown(`gigsbook-reset-cooldown:${user?.id ?? 'anon'}`);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!isStrongLoginPassword(next)) return setError(t.auth.passwordRules);
    if (next !== confirm) return setError(t.settingsPassword.mismatch);
    if (next === current) return setError(t.settingsPassword.sameAsOld);
    setBusy(true);
    // Verifikasi password lama dulu (perangkat yang terbuka tidak cukup untuk mengganti password).
    const check = await supabase.auth.signInWithPassword({ email, password: current });
    if (check.error) {
      setBusy(false);
      return setError(check.error.status === 400 ? t.settingsPassword.wrongCurrent : t.settingsPassword.failed);
    }
    const { error: updateError } = await supabase.auth.updateUser({ password: next });
    if (updateError) {
      setBusy(false);
      return setError(updateError.code === 'weak_password' ? t.auth.passwordRejected : t.settingsPassword.failed);
    }
    // Keamanan: sesi login di perangkat lain dicabut (sesi ini tetap aktif). Gagal di sini tidak membatalkan penggantian password.
    await supabase.auth.signOut({ scope: 'others' }).catch(() => {});
    setBusy(false);
    setCurrent(''); setNext(''); setConfirm('');
    toast(t.settingsPassword.changed);
  }

  async function onSendReset() {
    setResetError(null);
    setResetBusy(true);
    const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${location.origin}/auth/callback?next=/reset-password`,
    });
    setResetBusy(false);
    if (resetErr) {
      // Cooldown hanya untuk batas per pengguna (ada hitungan detik). Batas email se-proyek ('busy') tidak
      // hilang dalam semenit, jadi cukup tampilkan pesannya tanpa hitung mundur palsu.
      const limit = classifyEmailLimit(resetErr);
      if (limit?.kind === 'wait') startCooldown(limit.seconds);
      return setResetError(emailLimitMessage(resetErr, t) ?? t.settingsPassword.forgotFailed);
    }
    setResetSent(true);
    startCooldown(RESET_COOLDOWN_SECONDS);
  }

  return (
    <Card className="flex flex-col gap-6">
      <div>
        <h2 className="text-lg font-bold">{t.settingsPassword.title}</h2>
        <p className="mt-1 text-sm text-muted">{t.settingsPassword.description}</p>
      </div>

      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        {error && <Alert tone="error">{error}</Alert>}
        <Field label={t.settingsPassword.current} type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
        <Field label={t.settingsPassword.newPassword} type="password" autoComplete="new-password" required minLength={MIN_LOGIN_PASSWORD_LENGTH} value={next} onChange={(e) => setNext(e.target.value)} hint={t.auth.passwordRules} />
        <Field label={t.settingsPassword.repeatNew} type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        <Button type="submit" className="self-start" disabled={busy}>{busy ? t.common.saving : t.settingsPassword.submit}</Button>
      </form>

      <hr className="border-border" />

      <div className="flex flex-col gap-4">
        <h3 className="font-bold">{t.settingsPassword.forgotTitle}</h3>
        <p className="text-sm text-muted">{fill(t.settingsPassword.forgotDescription, { email })}</p>
        {resetError && <Alert tone="error">{resetError}</Alert>}
        {resetSent && <Alert tone="success">{fill(t.settingsPassword.forgotSent, { email })}</Alert>}
        <Button variant="secondary" className="self-start" disabled={resetBusy || remaining > 0 || !email} onClick={() => void onSendReset()}>
          {resetBusy
            ? t.auth.sending
            : remaining > 0
              ? fill(t.settingsPassword.forgotWait, { seconds: remaining })
              : resetSent ? t.settingsPassword.forgotResend : t.settingsPassword.forgotButton}
        </Button>
      </div>
    </Card>
  );
}
