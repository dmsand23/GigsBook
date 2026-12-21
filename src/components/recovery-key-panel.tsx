'use client';
// src/components/recovery-key-panel.tsx - menampilkan Recovery Key (sekali) dengan salin/unduh.
import { useState } from 'react';
import { Alert, Button } from '@/components/ui';
import { useLanguage } from '@/lib/i18n';

export function RecoveryKeyPanel({ recoveryKey }: { recoveryKey: string }) {
  const { t } = useLanguage();
  const [copied, setCopied] = useState(false);
  function download() {
    const blob = new Blob([`GigsBook - Recovery Key\n\n${recoveryKey}\n\n${t.recovery.downloadNote}\n`], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'gigsbook-recovery-key.txt';
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <div className="flex flex-col gap-3">
      <p className="break-all rounded-xl border border-border bg-bg p-4 font-mono text-sm leading-relaxed" aria-label={t.recovery.newKeyLabel}>{recoveryKey}</p>
      <div className="flex gap-2">
        <Button variant="secondary" className="flex-1" onClick={async () => { await navigator.clipboard.writeText(recoveryKey); setCopied(true); }}>{copied ? t.vault.copied : t.vault.copy}</Button>
        <Button variant="secondary" className="flex-1" onClick={download}>{t.vault.downloadTxt}</Button>
      </div>
      <Alert tone="warning">{t.recovery.oldKeyWarning}</Alert>
    </div>
  );
}
