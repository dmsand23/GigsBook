-- GigsBook (sebelumnya Music Event Tracker): migrasi awal.
-- Jalankan di Supabase Dashboard > SQL Editor (atau `supabase db push`).
-- Prinsip: server hanya menyimpan ciphertext. Tidak ada service role di aplikasi.

-- ============ Fungsi umum ============
create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end; $$;

-- ============ profiles: material kunci (terbungkus) + meta terenkripsi ============
create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (display_name is null or char_length(display_name) between 1 and 60),
  kdf_salt text not null check (char_length(kdf_salt) between 16 and 64),
  kdf_iterations integer not null check (kdf_iterations between 600000 and 10000000),
  wrapped_dek text not null check (char_length(wrapped_dek) between 40 and 200),
  wrapped_dek_recovery text not null check (char_length(wrapped_dek_recovery) between 40 and 200),
  meta_ciphertext text check (meta_ciphertext is null or char_length(meta_ciphertext) <= 20000),
  meta_iv text check (meta_iv is null or char_length(meta_iv) = 16),
  check ((meta_ciphertext is null) = (meta_iv is null)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- ============ events: satu baris = satu blob terenkripsi ============
create table public.events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  ciphertext text not null check (char_length(ciphertext) between 1 and 200000),
  iv text not null check (char_length(iv) = 16),
  poster_path text,
  schema_version smallint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (poster_path is null or poster_path like user_id::text || '/%')
);
create index events_user_created_idx on public.events (user_id, created_at desc);
create trigger events_updated_at before update on public.events
  for each row execute function public.set_updated_at();

-- Batas per akun agar free tier tidak jebol.
create or replace function public.enforce_event_limit()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.events where user_id = new.user_id) >= 1000 then
    raise exception 'Batas 1000 event per akun tercapai';
  end if;
  return new;
end; $$;
create trigger events_limit before insert on public.events
  for each row execute function public.enforce_event_limit();

-- ============ user_settings: preferensi tampilan (tidak sensitif) ============
create table public.user_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  theme text not null default 'system' check (theme in ('light', 'dark', 'system')),
  accent text not null default 'violet' check (accent in ('violet', 'blue', 'green', 'orange', 'pink')),
  ui_size text not null default 'normal' check (ui_size in ('small', 'normal', 'large')),
  updated_at timestamptz not null default now()
);
create trigger user_settings_updated_at before update on public.user_settings
  for each row execute function public.set_updated_at();

-- Buat baris settings otomatis saat akun baru terdaftar.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.user_settings (user_id) values (new.id) on conflict do nothing;
  return new;
end; $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============ Row Level Security ============
alter table public.profiles enable row level security;
alter table public.events enable row level security;
alter table public.user_settings enable row level security;

revoke all on public.profiles, public.events, public.user_settings from anon, authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.events to authenticated;
grant select, insert, update on public.user_settings to authenticated;

create policy profiles_select_own on public.profiles for select to authenticated
  using ((select auth.uid()) = user_id);
create policy profiles_insert_own on public.profiles for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy profiles_update_own on public.profiles for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create policy events_select_own on public.events for select to authenticated
  using ((select auth.uid()) = user_id);
create policy events_insert_own on public.events for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy events_update_own on public.events for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy events_delete_own on public.events for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy settings_select_own on public.user_settings for select to authenticated
  using ((select auth.uid()) = user_id);
create policy settings_insert_own on public.user_settings for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy settings_update_own on public.user_settings for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- ============ Storage: bucket privat untuk poster terenkripsi ============
-- Path wajib: <user_id>/<event_id>/<uuid>.bin ; isi file = ciphertext (bukan gambar).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('posters', 'posters', false, 307200, array['application/octet-stream'])
on conflict (id) do update
  set public = false, file_size_limit = 307200, allowed_mime_types = array['application/octet-stream'];

create policy posters_select_own on storage.objects for select to authenticated
  using (bucket_id = 'posters' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy posters_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'posters' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy posters_update_own on storage.objects for update to authenticated
  using (bucket_id = 'posters' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'posters' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy posters_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'posters' and (storage.foldername(name))[1] = (select auth.uid())::text);
