'use client';
// src/app/(auth)/layout.tsx - halaman login/daftar/lupa password: jika sudah login, langsung ke aplikasi.
import { useEffect, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from '@/components/providers/session-provider';

export default function AuthGroupLayout({ children }: { children: ReactNode }) {
  const { status } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (status !== 'signed-out' && status !== 'loading') router.replace('/dashboard');
  }, [status, router]);
  return <>{children}</>;
}
