'use client';
// src/components/settings/settings-back.tsx - bingkai halaman setelan per kategori: tombol kembali + isi.
import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { useLanguage } from '@/lib/i18n';

export function SettingsSubpage({ children }: { children: ReactNode }) {
  const { t } = useLanguage();
  return (
    <div className="flex max-w-3xl flex-col gap-4 lg:gap-5">
      <Link
        prefetch
        href="/settings"
        className="-ml-2 inline-flex h-10 items-center gap-1 self-start rounded-xl pl-1.5 pr-3 text-[15px] font-semibold text-accent-fg transition hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <ChevronLeft size={18} aria-hidden /> {t.settings.title}
      </Link>
      {children}
    </div>
  );
}
