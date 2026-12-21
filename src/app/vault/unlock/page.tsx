'use client';
// src/app/vault/unlock/page.tsx - buka Vault dengan passphrase, atau pulihkan dengan Recovery Key.
import { useState, type FormEvent } from 'react';
import { Alert, AuthCard, Button, Field, Spinner } from '@/components/ui';
import { useSession } from '@/components/providers/session-provider';
import { useGate } from '@/lib/use-gate';
import { CryptoError } from '@/lib/crypto/primitives';
import { MIN_PASSPHRASE_LENGTH } from '@/lib/crypto/vault';
import { fill, useLanguage } from '@/lib/i18n';

export default function VaultUnlockPage() {
  const ready = useGate('locked');
  const { unlock, recover, signOut, lockReason } = useSession();
  const { t } = useLanguage();
  const [mode, setMode] = useState<'passphrase' | 'recovery'>('passphrase');
  const [passphrase, setPassphrase] = useState('');
  const [recoveryKey, setRecoveryKey] = useState('');
  const [newPassphrase, setNewPassphrase] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!ready) return <AuthCard title={t.vault.title}><Spinner /></AuthCard>;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === 'passphrase') await unlock(passphrase);
      else await recover(recoveryKey, newPassphrase);
    } catch (err) {
      setError(err instanceof CryptoError ? err.message : t.vault.unlockFailed);
      setBusy(false);
    }
  }

  return (
    <AuthCard
      title={t.vault.unlockTitle}
      subtitle={mode === 'passphrase' ? t.vault.unlockSubtitlePassphrase : t.vault.unlockSubtitleRecovery}
      footer={<button onClick={() => void signOut()} className="font-bold text-accent-fg">{t.appShell.signOut}</button>}
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        {error && <Alert tone="error">{error}</Alert>}
        {!error && lockReason === 'expired' && <Alert tone="info">{t.vault.sessionExpired}</Alert>}
        {mode === 'passphrase' ? (
          <Field label={t.vault.passphrase} type="password" autoComplete="current-password" required autoFocus value={passphrase} onChange={(e) => setPassphrase(e.target.value)} />
        ) : (
          <>
            <Field label={t.vault.recoveryKey} required autoComplete="off" spellCheck={false} value={recoveryKey} onChange={(e) => setRecoveryKey(e.target.value)} className="font-mono text-sm" />
            <Field label={t.vault.newPassphrase} type="password" autoComplete="new-password" required minLength={MIN_PASSPHRASE_LENGTH} value={newPassphrase} onChange={(e) => setNewPassphrase(e.target.value)} hint={fill(t.vault.minCharsHint, { min: MIN_PASSPHRASE_LENGTH })} />
          </>
        )}
        <Button type="submit" disabled={busy}>{busy ? t.auth.processing : mode === 'passphrase' ? t.vault.unlockButton : t.vault.recoverAndUnlock}</Button>
        <button
          type="button"
          onClick={() => { setMode(mode === 'passphrase' ? 'recovery' : 'passphrase'); setError(null); }}
          className="text-center text-sm text-muted hover:text-fg"
        >
          {mode === 'passphrase' ? t.vault.forgotPassphrase : t.vault.backToPassphrase}
        </button>
      </form>
    </AuthCard>
  );
}
