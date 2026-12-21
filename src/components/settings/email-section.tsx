'use client';
// src/components/settings/email-section.tsx - ganti email login.
// Supabase mengirim tautan konfirmasi (ke email baru, dan ke email lama bila "Secure email change" aktif).
// Email baru baru berlaku setelah tautan dibuka; selama itu user.new_email menandai permintaan yang tertunda.
// Email tidak dipakai sebagai kunci enkripsi (kunci Vault dari passphrase), jadi data tidak terpengaruh.
import { useState, type FormEvent } from 'react';
import { Alert, Button, Card, Field } from '@/components/ui';
import { useSession } from '@/components/providers/session-provider';
import { useToast } from '@/components/toast';
import { fill, useLanguage } from '@/lib/i18n';
import { emailLimitMessage } from '@/lib/auth-errors';

export function EmailSection() {
  const { supabase, user } = useSession();
  const { t } = useLanguage();
  const { toast } = useToast();
  const [newEmail, setNewEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);

  const currentEmail = user?.email ?? '';
  const pendingEmail = user?.new_email ?? null;
  const redirectTo = () => `${location.origin}/auth/callback?next=/settings/account`;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSentTo(null);
    const target = newEmail.trim();
    if (target.toLowerCase() === currentEmail.toLowerCase()) return setError(t.settingsEmail.sameEmail);
    setBusy(true);
    // Pastikan yang meminta benar-benar pemilik akun (perangkat bisa saja sedang terbuka di tangan orang lain).
    const check = await supabase.auth.signInWithPassword({ email: currentEmail, password });
    if (check.error) {
      setBusy(false);
      return setError(check.error.status === 400 ? t.settingsEmail.wrongPassword : t.settingsEmail.failed);
    }
    // Pesan galat sengaja umum: tidak membocorkan apakah email tujuan sudah terdaftar.
    const { error: updateError } = await supabase.auth.updateUser({ email: target }, { emailRedirectTo: redirectTo() });
    setBusy(false);
    if (updateError) return setError(emailLimitMessage(updateError, t) ?? t.settingsEmail.failed);
    setSentTo(target);
    setNewEmail('');
    setPassword('');
  }

  async function onResend() {
    if (!pendingEmail) return;
    setResending(true);
    const { error: resendError } = await supabase.auth.resend({
      type: 'email_change',
      email: pendingEmail,
      options: { emailRedirectTo: redirectTo() },
    });
    setResending(false);
    if (resendError) toast(emailLimitMessage(resendError, t) ?? t.settingsEmail.resendFailed, 'error');
    else toast(t.settingsEmail.resent);
  }

  return (
    <Card className="flex flex-col gap-4">
      <div>
        <h2 className="text-lg font-bold">{t.settingsEmail.title}</h2>
        <p className="mt-1 text-sm text-muted">{t.settingsEmail.description}</p>
      </div>

      {sentTo
        ? <Alert tone="success">{fill(t.settingsEmail.sent, { email: sentTo })}</Alert>
        : pendingEmail && <Alert tone="warning">{fill(t.settingsEmail.pending, { email: pendingEmail })}</Alert>}
      {pendingEmail && (
        <Button variant="secondary" className="self-start" disabled={resending} onClick={() => void onResend()}>
          {resending ? t.auth.sending : t.settingsEmail.resend}
        </Button>
      )}

      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        {error && <Alert tone="error">{error}</Alert>}
        <Field label={t.settingsEmail.current} value={currentEmail} readOnly />
        <Field label={t.settingsEmail.newEmail} type="email" autoComplete="email" required value={newEmail} onChange={(e) => setNewEmail(e.target.value)} />
        <Field label={t.settingsEmail.password} type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} hint={t.settingsEmail.passwordHint} />
        <Button type="submit" className="self-start" disabled={busy}>{busy ? t.auth.sending : t.settingsEmail.submit}</Button>
      </form>

      <p className="text-xs text-muted">{t.settingsEmail.note}</p>
    </Card>
  );
}
