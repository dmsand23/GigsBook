'use client';
// src/app/(app)/layout.tsx - semua halaman aplikasi: wajib login + Vault terbuka.
import { useEffect, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { AppShell } from '@/components/app-shell';
import { EventsProvider } from '@/components/providers/events-provider';
import { useSession } from '@/components/providers/session-provider';
import { ToastProvider } from '@/components/toast';
import { Alert, Button, Spinner } from '@/components/ui';
import { useLanguage } from '@/lib/i18n';

export default function AppGroupLayout({ children }: { children: ReactNode }) {
  const { status, retryProfile } = useSession();
  const { t } = useLanguage();
  const router = useRouter();

  useEffect(() => {
    if (status === 'signed-out') router.replace('/login');
    else if (status === 'needs-setup') router.replace('/vault/setup');
    else if (status === 'locked') router.replace('/vault/unlock');
  }, [status, router]);

  if (status === 'error') {
    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 px-4">
        <Alert tone="error">{t.auth.loadProfileError}</Alert>
        <Button onClick={retryProfile}>{t.auth.retry}</Button>
      </div>
    );
  }
  if (status !== 'unlocked') {
    return <div className="flex min-h-screen items-center justify-center"><Spinner /></div>;
  }
  return (
    <EventsProvider>
      <ToastProvider>
        <AppShell>{children}</AppShell>
      </ToastProvider>
    </EventsProvider>
  );
}
