'use client';
// src/lib/use-gate.ts - penjaga halaman Vault (setup/unlock): arahkan ke halaman yang sesuai status.
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from '@/components/providers/session-provider';

export function useGate(expected: 'needs-setup' | 'locked') {
  const { status } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (status === 'signed-out') router.replace('/login');
    else if (status === 'unlocked') router.replace('/dashboard');
    else if (status === 'needs-setup' && expected === 'locked') router.replace('/vault/setup');
    else if (status === 'locked' && expected === 'needs-setup') router.replace('/vault/unlock');
  }, [status, expected, router]);
  return status === expected;
}
