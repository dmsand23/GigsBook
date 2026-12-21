// src/app/u/[username]/page.tsx - profil publik: daftar event yang dihadiri (TANPA biaya). Tidak perlu login.
// Dirender di server lewat dua fungsi database (get_public_profile / get_public_events); tabel tidak bisa dibaca anon.
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@supabase/supabase-js';
import { Brand } from '@/components/brand';
import { USERNAME_RE } from '@/lib/public-profile';
import { categoryLabel, formatEventDates } from '@/lib/schemas/event';
import { cookies } from 'next/headers';
import { DICTIONARIES, LANGUAGE_COOKIE, fill, isLanguage, localeOf, type Language } from '@/lib/i18n/dictionaries';

export const dynamic = 'force-dynamic';

// Bahasa website dari cookie toggle (bukan per akun); bawaan Indonesia.
async function pageLanguage(): Promise<Language> {
  const value = (await cookies()).get(LANGUAGE_COOKIE)?.value;
  return isLanguage(value) ? value : 'id';
}

interface PublicProfileRow { username: string; display_name: string | null; bio: string | null; event_count: number | string }
interface PublicEventRow {
  name: string; date_start: string; date_end: string; venue: string; city: string; category: string; performers: string[];
}

async function load(rawUsername: string) {
  let username: string;
  try {
    username = decodeURIComponent(rawUsername).toLowerCase();
  } catch {
    return null; // URL rusak (mis. "%E0%A4%A") -> "tidak ditemukan", bukan galat server
  }
  if (!USERNAME_RE.test(username)) return null;
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const [p, e] = await Promise.all([
    supabase.rpc('get_public_profile', { p_username: username }),
    supabase.rpc('get_public_events', { p_username: username }),
  ]);
  const profile = (p.data as PublicProfileRow[] | null)?.[0];
  if (p.error || !profile) return null;
  return { profile, events: ((e.data as PublicEventRow[] | null) ?? []) };
}

export async function generateMetadata({ params }: { params: Promise<{ username: string }> }): Promise<Metadata> {
  const t = DICTIONARIES[await pageLanguage()];
  const data = await load((await params).username);
  if (!data) return { title: t.publicPage.notFoundTitle };
  const { profile } = data;
  const title = `${profile.display_name || `@${profile.username}`} (@${profile.username})`;
  const description = fill(t.publicPage.metaDescription, { count: Number(profile.event_count) });
  return { title, description, openGraph: { title, description, type: 'profile' }, twitter: { card: 'summary', title, description } };
}

export default async function PublicProfilePage({ params }: { params: Promise<{ username: string }> }) {
  const lang = await pageLanguage();
  const t = DICTIONARIES[lang];
  const data = await load((await params).username);
  if (!data) notFound();
  const { profile, events } = data;

  const byYear = new Map<string, PublicEventRow[]>();
  for (const ev of events) {
    const y = ev.date_start.slice(0, 4);
    byYear.set(y, [...(byYear.get(y) ?? []), ev]);
  }
  const performers = new Set(events.flatMap((ev) => ev.performers.map((x) => x.toLocaleLowerCase(localeOf(lang)))));
  const venues = new Set(events.filter((ev) => ev.venue).map((ev) => ev.venue.toLocaleLowerCase(localeOf(lang))));

  return (
    <div className="min-h-screen">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-4 sm:px-6">
          <Brand size={30} textClassName="text-lg" />
          <Link href="/register" className="text-sm font-semibold text-accent-fg hover:underline">{t.publicPage.createYourOwn}</Link>
        </div>
      </header>

      <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6">
        <section className="flex flex-col gap-2">
          <h1 className="text-3xl font-extrabold lg:text-4xl">{profile.display_name || `@${profile.username}`}</h1>
          {profile.display_name && <p className="text-muted">@{profile.username}</p>}
          {profile.bio && <p className="whitespace-pre-wrap">{profile.bio}</p>}
          <dl className="mt-2 flex flex-wrap gap-x-8 gap-y-2">
            {[[t.publicPage.statEvents, events.length], [t.publicPage.statPerformers, performers.size], [t.publicPage.statVenues, venues.size]].map(([label, n]) => (
              <div key={label as string}><dt className="text-sm text-muted">{label}</dt><dd className="text-2xl font-extrabold">{n}</dd></div>
            ))}
          </dl>
        </section>

        {events.length === 0 ? (
          <p className="rounded-2xl border border-border bg-surface p-5 text-muted">{t.publicPage.noSharedEvents}</p>
        ) : (
          [...byYear.entries()].map(([year, list]) => (
            <section key={year} className="flex flex-col gap-3" aria-label={fill(t.publicPage.yearLabel, { year })}>
              <h2 className="text-lg font-bold text-muted">{year}</h2>
              <ul className="flex flex-col gap-3">
                {list.map((ev, i) => (
                  <li key={`${ev.name}-${ev.date_start}-${i}`} className="rounded-2xl border border-border bg-surface p-5">
                    <p className="text-sm font-medium text-accent-fg">{categoryLabel(ev.category, lang)}</p>
                    <h3 className="text-xl font-bold">{ev.name}</h3>
                    <p className="mt-0.5 text-sm text-muted">
                      {formatEventDates({ date: ev.date_start, festival: ev.date_end !== ev.date_start ? { days: [{ id: 'a', date: ev.date_start }, { id: 'b', date: ev.date_end }], stages: [] } : undefined }, lang)}
                      {ev.venue ? ` · ${ev.venue}` : ''}{ev.city ? `, ${ev.city}` : ''}
                    </p>
                    {ev.performers.length > 0 && (
                      <ul className="mt-3 flex flex-wrap gap-2" aria-label={t.publicPage.performersWatched}>
                        {ev.performers.map((x, j) => <li key={`${x}-${j}`} className="rounded-full bg-accent-soft px-3 py-1 text-sm text-accent-fg">{x}</li>)}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
        <p className="text-center text-xs text-muted">{t.publicPage.footerNote}</p>
      </main>
    </div>
  );
}
