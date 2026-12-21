'use client';
// src/components/settings/security-section.tsx - ganti passphrase Vault, buat Recovery Key baru.
import { useState, type FormEvent } from 'react';
import { Alert, Button, Card, Field } from '@/components/ui';
import { RecoveryKeyPanel } from '@/components/recovery-key-panel';
import { useSession } from '@/components/providers/session-provider';
import { useToast } from '@/components/toast';
import { CryptoError } from '@/lib/crypto/primitives';
import { MIN_PASSPHRASE_LENGTH } from '@/lib/crypto/vault';
import { fill, useLanguage } from '@/lib/i18n';

const message = (err: unknown, fallback: string) => (err instanceof CryptoError ? err.message : fallback);

export function SecuritySection() {
  const { changeVaultPassphrase, regenerateRecovery } = useSession();
  const { t } = useLanguage();
  const { toast } = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [changeError, setChangeError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [recoveryPass, setRecoveryPass] = useState('');
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [newKey, setNewKey] = useState<string | null>(null);

  async function onChange(e: FormEvent) {
    e.preventDefault();
    setChangeError(null);
    if (next !== confirm) return setChangeError(t.settingsSecurity.confirmMismatch);
    setBusy(true);
    try {
      await changeVaultPassphrase(current, next);
      setCurrent(''); setNext(''); setConfirm('');
      toast(t.settingsSecurity.changed);
    } catch (err) {
      setChangeError(message(err, t.settingsSecurity.genericError));
    }
    setBusy(false);
  }

  async function onRegenerate(e: FormEvent) {
    e.preventDefault();
    setRecoveryError(null);
    setBusy(true);
    try {
      setNewKey(await regenerateRecovery(recoveryPass));
      setRecoveryPass('');
    } catch (err) {
      setRecoveryError(message(err, t.settingsSecurity.genericError));
    }
    setBusy(false);
  }

  return (
    <Card className="flex flex-col gap-6">
      <div>
        <h2 className="text-lg font-bold">{t.settingsSecurity.title}</h2>
        <p className="mt-1 text-sm text-muted">{t.settingsSecurity.description}</p>
      </div>

      <form onSubmit={onChange} className="flex flex-col gap-4">
        <h3 className="font-bold">{t.settingsSecurity.changeTitle}</h3>
        {changeError && <Alert tone="error">{changeError}</Alert>}
        <Field label={t.settingsSecurity.currentPassphrase} type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
        <Field label={t.settingsSecurity.newPassphrase} type="password" autoComplete="new-password" required minLength={MIN_PASSPHRASE_LENGTH} value={next} onChange={(e) => setNext(e.target.value)} hint={fill(t.settingsSecurity.minLengthHint, { min: MIN_PASSPHRASE_LENGTH })} />
        <Field label={t.settingsSecurity.repeatNewPassphrase} type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        <Button type="submit" className="self-start" disabled={busy}>{t.settingsSecurity.changeButton}</Button>
      </form>

      <hr className="border-border" />

      <form onSubmit={onRegenerate} className="flex flex-col gap-4">
        <h3 className="font-bold">{t.settingsSecurity.recoveryTitle}</h3>
        <p className="text-sm text-muted">{t.settingsSecurity.recoveryDescription}</p>
        {recoveryError && <Alert tone="error">{recoveryError}</Alert>}
        {newKey ? <RecoveryKeyPanel recoveryKey={newKey} /> : (
          <>
            <Field label={t.settingsSecurity.vaultPassphrase} type="password" autoComplete="current-password" required value={recoveryPass} onChange={(e) => setRecoveryPass(e.target.value)} />
            <Button type="submit" variant="secondary" className="self-start" disabled={busy}>{t.settingsSecurity.createRecoveryButton}</Button>
          </>
        )}
      </form>
    </Card>
  );
}
