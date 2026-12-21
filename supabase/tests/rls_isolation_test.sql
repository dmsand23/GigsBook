-- Uji isolasi data antar pengguna. Jalankan setelah mock_supabase.sql + migrasi 0001_init.sql
-- (lihat DEPLOYMENT.md, bagian "Uji RLS lokal"). Gagal = ada baris `ERROR`.
\set ON_ERROR_STOP on

create function public.zz_assert(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'GAGAL: %', msg; end if;
  raise notice 'LULUS: %', msg;
end $$;
grant execute on function public.zz_assert(boolean, text) to anon, authenticated;

insert into auth.users (id, email) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'a@test'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'b@test');

-- ============ A menulis datanya ============
set role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', false) \gset
insert into public.profiles (user_id, display_name, kdf_salt, kdf_iterations, wrapped_dek, wrapped_dek_recovery)
  values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'A', repeat('s', 22), 600000, repeat('w', 60), repeat('r', 60));
insert into public.events (ciphertext, iv) values ('c1', repeat('i', 16)), ('c2', repeat('i', 16));
reset role;
-- Poster lama milik A disisipkan sebagai pemilik proyek (setelah 0003, pengguna tidak bisa lagi mengunggah poster; berkas lama tetap ada).
insert into storage.objects (bucket_id, name) values ('posters', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/e1/x.bin');

-- ============ B mencoba mengakses data A ============
set role authenticated;
select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', false) \gset
do $$
declare n int; ok boolean;
begin
  select count(*) into n from public.events;        perform public.zz_assert(n = 0, 'B tidak bisa MELIHAT event milik A');
  select count(*) into n from public.profiles;      perform public.zz_assert(n = 0, 'B tidak bisa melihat profil/kunci terbungkus A');
  select count(*) into n from public.user_settings; perform public.zz_assert(n = 1, 'B hanya melihat settings miliknya sendiri');
  select count(*) into n from storage.objects;      perform public.zz_assert(n = 0, 'B tidak bisa melihat poster A');

  update public.events set ciphertext = 'hack';     get diagnostics n = row_count;
  perform public.zz_assert(n = 0, 'B tidak bisa MENGUBAH event A');
  delete from public.events;                        get diagnostics n = row_count;
  perform public.zz_assert(n = 0, 'B tidak bisa MENGHAPUS event A');
  delete from storage.objects;                      get diagnostics n = row_count;
  perform public.zz_assert(n = 0, 'B tidak bisa menghapus poster A');
  update public.profiles set wrapped_dek = 'x';     get diagnostics n = row_count;
  perform public.zz_assert(n = 0, 'B tidak bisa menimpa kunci terbungkus A');

  ok := false;
  begin insert into public.events (user_id, ciphertext, iv) values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'x', repeat('i', 16));
  exception when insufficient_privilege then ok := true; end;
  perform public.zz_assert(ok, 'B tidak bisa menyisipkan event atas nama A');

  ok := false;
  begin insert into storage.objects (bucket_id, name) values ('posters', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/e9/y.bin');
  exception when insufficient_privilege then ok := true; end;
  perform public.zz_assert(ok, 'B tidak bisa mengunggah poster ke folder A');

  ok := false;
  begin insert into public.profiles (user_id, kdf_salt, kdf_iterations, wrapped_dek, wrapped_dek_recovery)
    values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', repeat('s', 22), 600000, repeat('w', 60), repeat('r', 60));
  exception when insufficient_privilege or unique_violation then ok := true; end;
  perform public.zz_assert(ok, 'B tidak bisa membuat profil atas nama A');

  -- B boleh menulis miliknya sendiri; user_id otomatis = auth.uid()
  insert into public.events (ciphertext, iv) values ('b1', repeat('i', 16));
  select count(*) into n from public.events where user_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  perform public.zz_assert(n = 1, 'B bisa menulis event miliknya (user_id terisi otomatis)');
end $$;
reset role;

-- ============ A memeriksa datanya utuh + batasan lain ============
set role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', false) \gset
do $$
declare n int; ok boolean;
begin
  select count(*) into n from public.events;        perform public.zz_assert(n = 2, 'Data A utuh setelah serangan B (2 event)');
  select count(*) into n from storage.objects;      perform public.zz_assert(n = 1, 'Poster A utuh');

  ok := false;
  begin update public.events set user_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  exception when insufficient_privilege then ok := true; end;
  perform public.zz_assert(ok, 'A tidak bisa memindahkan kepemilikan event ke B');

  ok := false;
  begin insert into public.events (ciphertext, iv, poster_path) values ('x', repeat('i', 16), 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb/e/p.bin');
  exception when check_violation then ok := true; end;
  perform public.zz_assert(ok, 'poster_path wajib berada di folder pemilik (CHECK)');

  ok := false;
  begin insert into public.events (ciphertext, iv) values ('x', 'pendek');
  exception when check_violation then ok := true; end;
  perform public.zz_assert(ok, 'iv dengan panjang salah ditolak (CHECK)');

  ok := false;
  begin insert into storage.objects (bucket_id, name) values ('posters', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb/e/z.bin');
  exception when insufficient_privilege then ok := true; end;
  perform public.zz_assert(ok, 'A tidak bisa mengunggah poster ke folder B');

  -- batas 1000 event per akun
  insert into public.events (ciphertext, iv) select 'c', repeat('i', 16) from generate_series(1, 998);
  select count(*) into n from public.events;        perform public.zz_assert(n = 1000, 'A mencapai 1000 event');
  ok := false;
  begin insert into public.events (ciphertext, iv) values ('x', repeat('i', 16));
  exception when raise_exception then ok := true; end;
  perform public.zz_assert(ok, 'Event ke-1001 ditolak (batas per akun)');

  ok := false;
  begin update public.profiles set kdf_iterations = 1000;
  exception when check_violation then ok := true; end;
  perform public.zz_assert(ok, 'Iterasi KDF di bawah 600.000 ditolak (CHECK)');
end $$;
reset role;

-- ============ Pengguna anonim (tanpa login) ============
set role anon;
do $$
declare ok boolean;
begin
  ok := false; begin perform count(*) from public.events;    exception when insufficient_privilege then ok := true; end;
  perform public.zz_assert(ok, 'anon tidak punya akses ke events');
  ok := false; begin perform count(*) from public.profiles;  exception when insufficient_privilege then ok := true; end;
  perform public.zz_assert(ok, 'anon tidak punya akses ke profiles');
  ok := false; begin perform count(*) from public.user_settings; exception when insufficient_privilege then ok := true; end;
  perform public.zz_assert(ok, 'anon tidak punya akses ke user_settings');
  perform public.zz_assert((select count(*) from storage.objects) = 0, 'anon tidak melihat poster apa pun');
end $$;
reset role;

-- ============ Konfigurasi bucket ============
do $$
declare b record;
begin
  select * into b from storage.buckets where id = 'posters';
  perform public.zz_assert(b.public = false, 'bucket posters privat');
  perform public.zz_assert(b.file_size_limit = 307200, 'bucket posters dibatasi 300 KB per file');
  perform public.zz_assert(b.allowed_mime_types = array['application/octet-stream'], 'bucket hanya menerima biner (ciphertext)');
end $$;

drop function public.zz_assert(boolean, text);
\echo === SEMUA UJI ISOLASI LULUS ===
