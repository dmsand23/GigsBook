'use client';
// src/app/(app)/settings/page.tsx - menu Pengaturan: satu tombol per kategori, isinya ada di sub-halaman.
import Link from 'next/link';
import {
  ChevronRight, Database, Globe, Info, Languages, Palette, ShieldCheck, User,
} from 'lucide-react';
import { useLanguage, type Dictionary } from '@/lib/i18n';

type CategoryKey = keyof Dictionary['settings']['categories'];

const ITEMS: { href: string; key: CategoryKey; icon: typeof User }[] = [
  { href: '/settings/profile', key: 'profile', icon: User },
  { href: '/settings/account', key: 'account', icon: ShieldCheck },
  { href: '/settings/public-profile', key: 'publicProfile', icon: Globe },
  { href: '/settings/language', key: 'language', icon: Languages },
  { href: '/settings/appearance', key: 'appearance', icon: Palette },
  { href: '/settings/data', key: 'data', icon: Database },
  { href: '/settings/about', key: 'about', icon: Info },
];

export default function SettingsPage() {
  const { t } = useLanguage();
  return (
    <div className="flex max-w-3xl flex-col gap-5 lg:gap-6">
      <h1 className="text-3xl font-extrabold lg:text-4xl">{t.settings.title}</h1>
      <nav aria-label={t.settings.title} className="grid gap-3 sm:grid-cols-2">
        {ITEMS.map(({ href, key, icon: Icon }) => (
          <Link
            prefetch
            key={href}
            href={href}
            className="flex min-h-[4.5rem] items-center gap-4 rounded-2xl border border-border bg-surface p-4 transition hover:bg-accent-soft/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent lg:p-5"
          >
            <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-fg">
              <Icon size={20} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-bold">{t.settings.categories[key].title}</span>
              <span className="block text-sm text-muted">{t.settings.categories[key].description}</span>
            </span>
            <ChevronRight size={18} aria-hidden className="shrink-0 text-muted" />
          </Link>
        ))}
      </nav>
    </div>
  );
}
