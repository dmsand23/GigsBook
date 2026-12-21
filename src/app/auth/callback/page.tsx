'use client';
// src/app/auth/callback/page.tsx - menukar kode dari tautan email (verifikasi / reset) menjadi sesi login.
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Alert, AuthCard, Spinner } from '@/components/ui';
import { useSession } from '@/components/providers/session-provider';
import { useLanguage } from '@/lib/i18n';
import { safeNextPath } from '@/lib/safe-redirect';

export default function AuthCallbackPage() {
  const { supabase } = useSession();
  const { t } = useLanguage();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return; // kode sekali pakai: jangan dijalankan dua kali (React Strict Mode)
    ran.current = true;
    const params = new URLSearchParams(location.search);
    const next = safeNextPath(params.get('next'));
    const code = params.get('code');
    const run = async () => {
      if (params.get('error')) throw new Error('link-error');
      if (!code) {
        router.replace(next);
        return;
      }
      // Client Supabase (detectSessionInUrl) biasanya SUDAH menukar kode ini sendiri begitu halaman dimuat.
      // Kode hanya bisa dipakai sekali, jadi penukaran manual kedua pasti gagal walau login sebenarnya berhasil.
      // getSession() menunggu inisialisasi client (termasuk penukaran otomatis itu) selesai.
      const hasSession = async () => (await supabase.auth.getSession()).data.session !== null;
      const alreadyExchanged = (await hasSession()) && !new URLSearchParams(location.search).has('code');
      if (!alreadyExchanged) {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (error && !(await hasSession())) throw error;
      }
      router.replace(next);
    };
    run().catch(() =>
      setError(t.auth.callbackError),
    );
  }, [supabase, router, t]);

  return (
    <AuthCard title={t.auth.verifying}>
      {error ? (
        <>
          <Alert tone="error">{error}</Alert>
          <Link prefetch href="/login" className="text-center text-sm font-bold text-accent-fg">{t.auth.goToLogin}</Link>
        </>
      ) : (
        <Spinner label={t.auth.finishingVerification} />
      )}
    </AuthCard>
  );
}
