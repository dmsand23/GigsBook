'use client';
// src/components/app-shell.tsx - header (logo + nama) di semua ukuran layar, sidebar (desktop >= lg),
// tab bar bawah + tombol Add Event melayang (mobile/tablet < lg).
import Link, { useLinkStatus } from 'next/link';
import { usePathname } from 'next/navigation';
import { BarChart3, LayoutDashboard, Lock, LogOut, Mic2, Plus, Settings, Ticket } from 'lucide-react';
import type { ReactNode } from 'react';
import { Brand } from '@/components/brand';
import { useSession } from '@/components/providers/session-provider';
import { fill, useLanguage, type Dictionary } from '@/lib/i18n';

// Label navigasi diambil dari kamus bahasa website (src/lib/i18n/locales/*.json).
const NAV: { href: string; label: (t: Dictionary) => string; shortLabel?: (t: Dictionary) => string; icon: typeof LayoutDashboard }[] = [
  { href: '/dashboard', label: (t) => t.nav.dashboard, icon: LayoutDashboard },
  { href: '/events', label: (t) => t.nav.myEvents, shortLabel: (t) => t.nav.myEventsShort, icon: Ticket },
  { href: '/statistics', label: (t) => t.nav.statistics, icon: BarChart3 },
  { href: '/performers', label: (t) => t.nav.performers, icon: Mic2 },
  { href: '/settings', label: (t) => t.nav.settings, icon: Settings },
];

function NavContent({ className, children }: { className: string; children: ReactNode }) {
  const { pending } = useLinkStatus();
  return <span className={`${className} transition-opacity duration-150 ${pending ? 'opacity-40' : ''}`}>{children}</span>;
}

function clock(ms: number, locale: string) {
  return new Date(ms).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }).replace('.', ':');
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { lock, signOut, vaultExpiresAt } = useSession();
  const { t, locale } = useLanguage();
  const showAddEvent = pathname === '/events'; // tombol Add Event hanya di bagian My Events
  const active = (href: string) => pathname === href || pathname.startsWith(href + '/');

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-border bg-surface/90 backdrop-blur supports-[backdrop-filter]:bg-surface/75">
        <div className="flex h-14 items-center justify-between gap-3 px-4 sm:px-6 lg:h-16">
          <Brand size={34} priority textClassName="text-lg lg:text-xl" />
          <div className="flex items-center gap-2">
            {showAddEvent && <Link prefetch href="/events/new" className="hidden h-10 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-[15px] font-semibold text-white transition hover:opacity-90 lg:inline-flex">
              <Plus size={18} aria-hidden /> {t.nav.addEvent}
            </Link>}
            <button
              type="button"
              onClick={lock}
              aria-label={t.appShell.lockVault}
              title={t.appShell.lockVault}
              className="flex h-10 w-10 items-center justify-center rounded-xl text-muted transition hover:bg-accent-soft hover:text-fg lg:hidden"
            >
              <Lock size={18} aria-hidden />
            </button>
          </div>
        </div>
      </header>

      <div className="flex">
        <aside className="sticky top-16 hidden h-[calc(100vh-4rem)] w-64 shrink-0 flex-col gap-6 overflow-y-auto border-r border-border bg-surface px-4 py-6 lg:flex xl:w-72 xl:px-5">
          <nav className="flex flex-col gap-1" aria-label={t.nav.mainNavigation}>
            {NAV.map(({ href, label, icon: Icon }) => (
              <Link prefetch
                key={href}
                href={href}
                aria-current={active(href) ? 'page' : undefined}
                className={`flex h-11 items-center gap-3 rounded-xl px-3.5 text-[15px] transition ${active(href) ? 'bg-accent-soft font-semibold text-accent-fg' : 'font-medium text-muted hover:bg-accent-soft/60 hover:text-fg'}`}
              >
                <NavContent className="flex items-center gap-3"><Icon size={18} aria-hidden /> {label(t)}</NavContent>
              </Link>
            ))}
          </nav>
          <div className="mt-auto flex flex-col gap-1 border-t border-border pt-4 text-sm">
            <p className="mb-2 flex items-start gap-2 rounded-xl bg-accent-soft px-3.5 py-2.5 leading-snug text-muted">
              <Lock size={14} aria-hidden className="mt-0.5 shrink-0" />
              <span>
                {t.appShell.vaultOpen}
                {vaultExpiresAt && <span className="block text-xs">{fill(t.appShell.vaultAutoLock, { time: clock(vaultExpiresAt, locale) })}</span>}
              </span>
            </p>
            <button type="button" onClick={lock} className="flex h-10 items-center gap-3 rounded-xl px-3.5 text-muted transition hover:bg-accent-soft/60 hover:text-fg">
              <Lock size={16} aria-hidden /> {t.appShell.lockVault}
            </button>
            <button type="button" onClick={() => void signOut()} className="flex h-10 items-center gap-3 rounded-xl px-3.5 text-muted transition hover:bg-accent-soft/60 hover:text-fg">
              <LogOut size={16} aria-hidden /> {t.appShell.signOut}
            </button>
          </div>
        </aside>

        <main className="min-w-0 flex-1">
          <div className="mx-auto w-full max-w-6xl px-4 py-6 pb-28 sm:px-6 lg:px-10 lg:py-10 lg:pb-14 xl:px-12">{children}</div>
        </main>
      </div>

      {showAddEvent && <Link prefetch
        href="/events/new"
        aria-label={t.nav.addEvent}
        className="fixed bottom-20 right-4 z-20 flex h-14 w-14 items-center justify-center rounded-full bg-accent text-white shadow-lg lg:hidden"
      >
        <Plus size={24} aria-hidden />
      </Link>}
      <nav
        aria-label={t.nav.mainNavigation}
        className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-5 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {NAV.map(({ href, label, shortLabel, icon: Icon }) => (
          <Link prefetch
            key={href}
            href={href}
            aria-current={active(href) ? 'page' : undefined}
            className={`flex h-16 flex-col items-center justify-center gap-1 text-[11px] transition-colors ${active(href) ? 'font-semibold text-accent-fg' : 'font-medium text-muted'}`}
          >
            <NavContent className="flex flex-col items-center gap-1">
              <Icon size={20} aria-hidden />
              {(shortLabel ?? label)(t)}
            </NavContent>
          </Link>
        ))}
      </nav>
    </div>
  );
}
