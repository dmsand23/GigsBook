'use client';
// src/app/vault/setup/page.tsx - membuat passphrase Vault + menampilkan Recovery Key (sekali).
import { useState, type FormEvent } from 'react';
import { Alert, AuthCard, Button, Field, Spinner } from '@/components/ui';
import { useSession } from '@/components/providers/session-provider';
import { useGate } from '@/lib/use-gate';
import { MIN_PASSPHRASE_LENGTH } from '@/lib/crypto/vault';
import { fill, useLanguage } from '@/lib/i18n';

export default function VaultSetupPage() {
  const ready = useGate('needs-setup');
  const { user, beginSetup, completeSetup } = useSession();
  const { t } = useLanguage();
  const [passphrase, setPassphrase] = useState('');
  const [confirm, setConfirm] = useState('');
  const [understood, setUnderstood] = useState(false);
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!ready) return <AuthCard title={t.vault.title}><Spinner /></AuthCard>;

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    if (passphrase !== confirm) return setError(t.vault.passphraseMismatch);
    setBusy(true);
    setError(null);
    try {
      setRecoveryKey(await beginSetup(passphrase));
    } catch (err) {
      setError(err instanceof Error ? err.message : t.vault.createFailed);
    }
    setBusy(false);
  }

  async function onFinish() {
    setBusy(true);
    setError(null);
    try {
      const metaName = typeof user?.user_metadata?.display_name === 'string' ? user.user_metadata.display_name : '';
      await completeSetup(metaName);
    } catch {
      setError(t.vault.saveFailed);
      setBusy(false);
    }
  }

  async function copyKey() {
    if (!recoveryKey) return;
    await navigator.clipboard.writeText(recoveryKey);
    setCopied(true);
  }

  function downloadKey() {
    if (!recoveryKey) return;
    const blob = new Blob([`GigsBook - Recovery Key\n\n${recoveryKey}\n\n${t.vault.downloadNote}\n`], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'gigsbook-recovery-key.txt';
    a.click();
    URL.revokeObjectURL(url);
  }

  if (recoveryKey) {
    return (
      <AuthCard title={t.vault.saveRecoveryTitle} subtitle={t.vault.saveRecoverySubtitle}>
        {error && <Alert tone="error">{error}</Alert>}
        <p className="break-all rounded-xl border border-border bg-bg p-4 font-mono text-sm leading-relaxed" aria-label={t.vault.recoveryKey}>{recoveryKey}</p>
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={() => void copyKey()}>{copied ? t.vault.copied : t.vault.copy}</Button>
          <Button variant="secondary" className="flex-1" onClick={downloadKey}>{t.vault.downloadTxt}</Button>
        </div>
        <Alert tone="warning">{t.vault.recoveryWarningBefore}<b>{t.vault.recoveryWarningBold}</b>{t.vault.recoveryWarningAfter}</Alert>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-1 h-4 w-4 accent-[var(--accent)]" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
          {t.vault.savedCheckbox}
        </label>
        <Button disabled={!saved || busy} onClick={() => void onFinish()}>{busy ? t.common.saving : t.vault.finishAndOpen}</Button>
      </AuthCard>
    );
  }

  return (
    <AuthCard title={t.vault.createPassphraseTitle} subtitle={t.vault.createPassphraseSubtitle}>
      <form onSubmit={onCreate} className="flex flex-col gap-4">
        {error && <Alert tone="error">{error}</Alert>}
        <Field label={t.vault.passphrase} type="password" autoComplete="new-password" required minLength={MIN_PASSPHRASE_LENGTH} value={passphrase} onChange={(e) => setPassphrase(e.target.value)} hint={fill(t.vault.passphraseHint, { min: MIN_PASSPHRASE_LENGTH })} />
        <Field label={t.vault.repeatPassphrase} type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        <Alert tone="warning">{t.vault.noResetWarningBefore}<b>{t.vault.noResetWarningBold}</b>{t.vault.noResetWarningAfter}</Alert>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" className="mt-1 h-4 w-4 accent-[var(--accent)]" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />
          {t.vault.understandCheckbox}
        </label>
        <Button type="submit" disabled={!understood || busy}>{busy ? t.vault.creatingKey : t.vault.continue}</Button>
      </form>
    </AuthCard>
  );
}
