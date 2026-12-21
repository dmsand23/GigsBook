'use client';
// src/components/settings/data-section.tsx - export (terenkripsi / JSON / CSV) dan import backup.
import { useState, type ChangeEvent } from 'react';
import { Alert, Button, Card, Field } from '@/components/ui';
import { useEvents } from '@/components/providers/events-provider';
import { useSession } from '@/components/providers/session-provider';
import { useToast } from '@/components/toast';
import {
  buildBackup, decryptBackup, downloadFile, encryptBackup, parseBackupText, toCsv, validateBackup,
  type BackupEvent, type EncryptedBackupFile,
} from '@/lib/backup';
import { CryptoError } from '@/lib/crypto/primitives';
import { MIN_PASSPHRASE_LENGTH } from '@/lib/crypto/vault';
import { saveEvent } from '@/lib/data/events';
import { DEFAULT_CATEGORIES } from '@/lib/schemas/event';
import { uid } from '@/lib/event-draft';
import { fill, useLanguage } from '@/lib/i18n';

const MAX_FILE_BYTES = 200 * 1024 * 1024;
const MAX_EVENTS = 1000;
const today = () => new Date().toLocaleDateString('sv-SE');
const dupKey = (p: { date: string; name: string }) => `${p.date}|${p.name.trim().toLowerCase()}`;

interface Prepared { events: BackupEvent[]; customCategories: string[]; invalid: number }

export function DataSection() {
  const { supabase, user, dek, meta, saveMeta } = useSession();
  const { events, reload } = useEvents();
  const { t } = useLanguage();
  const { toast } = useToast();
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [backupPassword, setBackupPassword] = useState('');
  const [encryptedFile, setEncryptedFile] = useState<EncryptedBackupFile | null>(null);
  const [importPassword, setImportPassword] = useState('');
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const busy = progress !== null;

  async function exportEncrypted() {
    if (!dek) return;
    setError(null);
    if (backupPassword.normalize('NFKC').length < MIN_PASSPHRASE_LENGTH) return setError(fill(t.settingsData.backupPasswordTooShort, { min: MIN_PASSPHRASE_LENGTH }));
    try {
      const items: BackupEvent[] = [];
      for (let i = 0; i < events.length; i++) {
        setProgress(fill(t.settingsData.preparingBackup, { current: i + 1, total: events.length }));
        const e = events[i];
        items.push({ payload: e.payload });
      }
      setProgress(t.settingsData.encryptingBackup);
      const file = await encryptBackup(buildBackup(items, meta.customCategories), backupPassword);
      downloadFile(`gigsbook-backup-${today()}.json`, JSON.stringify(file), 'application/json');
      setBackupPassword('');
      toast(t.settingsData.encryptedDownloaded);
    } catch (err) {
      setError(err instanceof CryptoError ? err.message : t.settingsData.createBackupError);
    }
    setProgress(null);
  }

  const exportJson = () => {
    downloadFile(`gigsbook-${today()}.json`, JSON.stringify(buildBackup(events.map((e) => ({ payload: e.payload })), meta.customCategories), null, 2), 'application/json');
    toast(t.settingsData.jsonDownloaded);
  };
  const exportCsv = () => {
    downloadFile(`gigsbook-${today()}.csv`, toCsv(events), 'text/csv;charset=utf-8');
    toast(t.settingsData.csvDownloaded);
  };

  function prepare(data: unknown) {
    try {
      setPrepared(validateBackup(data));
      setEncryptedFile(null);
      setImportPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : t.settingsData.invalidFile);
    }
  }

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null); setPrepared(null); setEncryptedFile(null);
    if (file.size > MAX_FILE_BYTES) return setError(t.settingsData.fileTooLarge);
    try {
      const parsed = parseBackupText(await file.text());
      if (parsed.kind === 'encrypted') setEncryptedFile(parsed.file);
      else prepare(parsed.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.settingsData.invalidFile);
    }
  }

  async function openEncrypted() {
    if (!encryptedFile) return;
    setError(null);
    setProgress(t.settingsData.openingBackup);
    try {
      prepare(await decryptBackup(encryptedFile, importPassword));
    } catch (err) {
      setError(err instanceof CryptoError ? err.message : t.settingsData.openBackupError);
    }
    setProgress(null);
  }

  async function runImport() {
    if (!prepared || !user || !dek) return;
    setError(null);
    const existing = new Set(events.map((e) => dupKey(e.payload)));
    let skipped = 0;
    const todo = prepared.events.filter((ev) => {
      if (skipDuplicates && existing.has(dupKey(ev.payload))) { skipped++; return false; }
      return true;
    });
    if (events.length + todo.length > MAX_EVENTS) return setError(fill(t.settingsData.overLimit, { max: MAX_EVENTS }));

    let ok = 0, failed = 0;
    for (let i = 0; i < todo.length; i++) {
      setProgress(fill(t.settingsData.importing, { current: i + 1, total: todo.length }));
      const ev = todo[i];
      const id = uid();
      try {
        await saveEvent(supabase, dek, user.id, { id, create: true, payload: ev.payload });
        ok++;
      } catch {
        failed++;
      }
    }

    // Gabungkan kategori kustom dari backup + kategori yang dipakai event impor.
    const known = new Set([...DEFAULT_CATEGORIES, ...meta.customCategories].map((c) => c.toLowerCase()));
    const merged = [...meta.customCategories];
    for (const c of [...prepared.customCategories, ...todo.map((t) => t.payload.category)]) {
      if (!known.has(c.toLowerCase())) { known.add(c.toLowerCase()); merged.push(c); }
    }
    if (merged.length > meta.customCategories.length) await saveMeta({ customCategories: merged.slice(0, 50) }).catch(() => undefined);

    reload();
    setPrepared(null);
    setProgress(null);
    toast(`${fill(t.settingsData.imported, { ok })}${skipped ? fill(t.settingsData.importedSkipped, { skipped }) : ''}${failed ? fill(t.settingsData.importedFailed, { failed }) : ''}`, failed ? 'error' : 'success');
  }

  return (
    <Card className="flex flex-col gap-6">
      <div>
        <h2 className="text-lg font-bold">{t.settingsData.title}</h2>
        <p className="mt-1 text-sm text-muted">{fill(t.settingsData.storedCount, { count: events.length })}</p>
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      {progress && <Alert tone="info">{progress}</Alert>}

      <section className="flex flex-col gap-3">
        <h3 className="font-bold">{t.settingsData.encryptedTitle}</h3>
        <p className="text-sm text-muted">{t.settingsData.encryptedDescription}</p>
        <Field label={t.settingsData.backupPassword} type="password" autoComplete="new-password" value={backupPassword} onChange={(e) => setBackupPassword(e.target.value)} hint={fill(t.settingsData.backupPasswordHint, { min: MIN_PASSPHRASE_LENGTH })} />
        <Button className="self-start" disabled={busy || events.length === 0} onClick={() => void exportEncrypted()}>{t.settingsData.downloadEncrypted}</Button>
      </section>

      <section className="flex flex-col gap-3">
        <h3 className="font-bold">{t.settingsData.plainTitle}</h3>
        <Alert tone="warning">{t.settingsData.plainWarningBefore}<b>{t.settingsData.plainWarningBold}</b>{t.settingsData.plainWarningAfter}</Alert>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" disabled={busy || events.length === 0} onClick={exportJson}>{t.settingsData.exportJson}</Button>
          <Button variant="secondary" disabled={busy || events.length === 0} onClick={exportCsv}>{t.settingsData.exportCsv}</Button>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h3 className="font-bold">{t.settingsData.importTitle}</h3>
        <label className="inline-flex h-11 cursor-pointer items-center self-start rounded-xl border border-border bg-surface px-4 text-[15px] font-bold hover:bg-accent-soft focus-within:outline-2 focus-within:outline-accent">
          {t.settingsData.chooseFile}
          <input type="file" accept="application/json,.json" className="sr-only" disabled={busy} onChange={(e) => void onFile(e)} />
        </label>
        {encryptedFile && (
          <div className="flex flex-col gap-3">
            <Field label={t.settingsData.backupPassword} type="password" autoComplete="off" value={importPassword} onChange={(e) => setImportPassword(e.target.value)} />
            <Button className="self-start" disabled={busy || !importPassword} onClick={() => void openEncrypted()}>{t.settingsData.openBackup}</Button>
          </div>
        )}
        {prepared && (
          <div className="flex flex-col gap-3 rounded-xl border border-border p-4">
            <p className="text-sm"><b>{prepared.events.length}</b> {t.settingsData.readyToImport}{prepared.invalid > 0 && <> {fill(t.settingsData.invalidSkipped, { count: prepared.invalid })}</>}</p>
            <label className="flex items-center gap-3 text-sm"><input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={skipDuplicates} onChange={(e) => setSkipDuplicates(e.target.checked)} />{t.settingsData.skipDuplicates}</label>
            <div className="flex gap-2">
              <Button disabled={busy || prepared.events.length === 0} onClick={() => void runImport()}>{t.settingsData.importNow}</Button>
              <Button variant="ghost" disabled={busy} onClick={() => setPrepared(null)}>{t.common.cancel}</Button>
            </div>
          </div>
        )}
        <p className="text-xs text-muted">{t.settingsData.importNote}</p>
      </section>
    </Card>
  );
}
