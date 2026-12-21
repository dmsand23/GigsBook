-- Uji isolasi untuk migrasi 0002 (profil publik). Jalankan di DB baru setelah mock_supabase.sql + 0001 + 0002.
\set ON_ERROR_STOP on
create function public.zz_assert(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'GAGAL: %', msg; end if;
  raise notice 'LULUS: %', msg;
end $$;
grant execute on function public.zz_assert(boolean, text) to anon, authenticated;

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a@test'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b@test') on conflict do nothing;

-- A membuat event + profil publik + event publik
set role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', false) \gset
insert into public.events (id, ciphertext, iv) values ('11111111-1111-1111-1111-111111111111', 'c', repeat('i', 16));
insert into public.public_profiles (username, display_name) values ('alice', 'Alice');
insert into public.public_events (event_id, name, date_start, date_end, category)
  values ('11111111-1111-1111-1111-111111111111', 'Fest A', '2026-01-01', '2026-01-01', 'Festival');
reset role;

-- B mencoba menyerang
set role authenticated;
select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', false) \gset
do $$
declare n int; ok boolean;
begin
  select count(*) into n from public.public_profiles; perform public.zz_assert(n = 0, 'B tidak bisa MELIHAT tabel public_profiles milik A langsung');
  select count(*) into n from public.public_events;   perform public.zz_assert(n = 0, 'B tidak bisa MELIHAT tabel public_events milik A langsung');
  update public.public_profiles set bio = 'hack';     get diagnostics n = row_count; perform public.zz_assert(n = 0, 'B tidak bisa mengubah profil publik A');
  delete from public.public_events;                   get diagnostics n = row_count; perform public.zz_assert(n = 0, 'B tidak bisa menghapus event publik A');
  ok := false;
  begin insert into public.public_events (event_id, name, date_start, date_end, category)
        values ('11111111-1111-1111-1111-111111111111', 'Spoof', '2026-01-01', '2026-01-01', 'x');
  exception when insufficient_privilege or unique_violation then ok := true; end;
  perform public.zz_assert(ok, 'B tidak bisa membagikan event milik A');
  ok := false;
  begin insert into public.public_profiles (user_id, username) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'bob');
  exception when insufficient_privilege then ok := true; end;
  perform public.zz_assert(ok, 'B tidak bisa membuat profil publik atas nama A');
  ok := false;
  begin insert into public.public_profiles (username) values ('admin');
  exception when check_violation then ok := true; end;
  perform public.zz_assert(ok, 'username terlarang ditolak');
  ok := false;
  begin insert into public.public_profiles (username) values ('Bad Name!');
  exception when check_violation then ok := true; end;
  perform public.zz_assert(ok, 'username tidak valid ditolak');
  ok := false;
  begin insert into public.public_profiles (username) values ('alice');
  exception when unique_violation then ok := true; end;
  perform public.zz_assert(ok, 'username ganda ditolak');
end $$;
reset role;

-- anon: tabel tertutup; hanya fungsi publik yang jalan
set role anon;
do $$
declare ok boolean; n int;
begin
  ok := false; begin perform count(*) from public.public_events; exception when insufficient_privilege then ok := true; end;
  perform public.zz_assert(ok, 'anon tidak bisa membaca tabel public_events');
  ok := false; begin perform count(*) from public.public_profiles; exception when insufficient_privilege then ok := true; end;
  perform public.zz_assert(ok, 'anon tidak bisa membaca tabel public_profiles');
  select count(*) into n from public.get_public_events('ALICE'); perform public.zz_assert(n = 1, 'anon bisa membaca event publik lewat fungsi');
  select count(*) into n from public.get_public_profile('alice'); perform public.zz_assert(n = 1, 'anon bisa membaca profil publik lewat fungsi');
  ok := false; begin perform public.username_available('zzz'); exception when insufficient_privilege then ok := true; end;
  perform public.zz_assert(ok, 'anon tidak bisa memanggil username_available');
  ok := false; begin insert into public.public_profiles (user_id, username) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'hax'); exception when insufficient_privilege then ok := true; end;
  perform public.zz_assert(ok, 'anon tidak bisa menulis profil publik');
end $$;
reset role;

-- is_public=false menyembunyikan
set role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', false) \gset
update public.public_profiles set is_public = false;
reset role;
set role anon;
select public.zz_assert((select count(*) from public.get_public_profile('alice')) = 0, 'profil disembunyikan tidak muncul');
select public.zz_assert((select count(*) from public.get_public_events('alice')) = 0, 'event profil tersembunyi tidak muncul');
reset role;
drop function public.zz_assert(boolean, text);
\echo === UJI PROFIL PUBLIK LULUS ===
