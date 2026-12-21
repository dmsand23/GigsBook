-- GigsBook: profil publik (username) + kehadiran yang dibagikan.
-- Jalankan SETELAH 0001_init.sql, di Supabase Dashboard > SQL Editor.
--
-- Prinsip: data event tetap terenkripsi (events.ciphertext). Yang dibagikan adalah SALINAN publik yang dibuat
-- di browser pemilik hanya saat ia memilih membagikan, berisi: nama event, tanggal, venue, kota, kategori, dan
-- performer yang ditonton. TIDAK ADA tiket, harga, biaya, refund, catatan, rundown, setlist, atau alamat.
-- Tabel TIDAK bisa dibaca anon; halaman publik membaca lewat dua fungsi di bawah (tanpa membocorkan user_id).

-- ============ public_profiles ============
create table public.public_profiles (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  username text not null unique
    check (username ~ '^[a-z0-9_]{3,24}$')
    check (username not in (
      'admin', 'api', 'app', 'auth', 'dashboard', 'events', 'forgot-password', 'login', 'register',
      'reset-password', 'settings', 'statistics', 'performers', 'vault', 'u', 'gigsbook', 'support', 'help', 'about'
    )),
  display_name text check (display_name is null or char_length(display_name) between 1 and 60),
  bio text check (bio is null or char_length(bio) <= 160),
  is_public boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger public_profiles_updated_at before update on public.public_profiles
  for each row execute function public.set_updated_at();

-- ============ public_events: salinan publik (tanpa biaya) ============
create table public.public_events (
  event_id uuid primary key references public.events (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  date_start date not null,
  date_end date not null,
  venue text not null default '' check (char_length(venue) <= 120),
  city text not null default '' check (char_length(city) <= 80),
  category text not null check (char_length(category) between 1 and 40),
  performers text[] not null default '{}'
    check (cardinality(performers) <= 100 and octet_length(array_to_string(performers, ',')) <= 12000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (date_end >= date_start)
);
create index public_events_user_date_idx on public.public_events (user_id, date_start desc);
create trigger public_events_updated_at before update on public.public_events
  for each row execute function public.set_updated_at();

-- ============ RLS: hanya pemilik; anon TIDAK punya akses langsung ============
alter table public.public_profiles enable row level security;
alter table public.public_events enable row level security;
revoke all on public.public_profiles, public.public_events from anon, authenticated;
grant select, insert, update, delete on public.public_profiles, public.public_events to authenticated;

create policy public_profiles_select_own on public.public_profiles for select to authenticated
  using ((select auth.uid()) = user_id);
create policy public_profiles_insert_own on public.public_profiles for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy public_profiles_update_own on public.public_profiles for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy public_profiles_delete_own on public.public_profiles for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy public_events_select_own on public.public_events for select to authenticated
  using ((select auth.uid()) = user_id);
-- Hanya boleh membagikan event milik sendiri.
create policy public_events_insert_own on public.public_events for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.events e where e.id = event_id and e.user_id = (select auth.uid()))
  );
create policy public_events_update_own on public.public_events for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy public_events_delete_own on public.public_events for delete to authenticated
  using ((select auth.uid()) = user_id);

-- ============ Fungsi baca publik (dipakai halaman /u/<username>) ============
create or replace function public.get_public_profile(p_username text)
returns table (username text, display_name text, bio text, event_count bigint)
language sql stable security definer set search_path = '' as $$
  select p.username, p.display_name, p.bio,
         (select count(*) from public.public_events e where e.user_id = p.user_id)
  from public.public_profiles p
  where p.username = lower(p_username) and p.is_public;
$$;

create or replace function public.get_public_events(p_username text)
returns table (name text, date_start date, date_end date, venue text, city text, category text, performers text[])
language sql stable security definer set search_path = '' as $$
  select e.name, e.date_start, e.date_end, e.venue, e.city, e.category, e.performers
  from public.public_events e
  join public.public_profiles p on p.user_id = e.user_id
  where p.username = lower(p_username) and p.is_public
  order by e.date_start desc, e.created_at desc
  limit 500;
$$;

-- Cek ketersediaan username (hanya untuk pengguna yang login).
create or replace function public.username_available(p_username text)
returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.public_profiles where username = lower(p_username));
$$;

revoke execute on function public.get_public_profile(text), public.get_public_events(text), public.username_available(text) from public;
grant execute on function public.get_public_profile(text), public.get_public_events(text) to anon, authenticated;
grant execute on function public.username_available(text) to authenticated;
