-- Uji migrasi 0003. Jalankan setelah mock_supabase.sql + 0001 + 0002 + 0003 (DB baru).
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

set role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', false) \gset
insert into public.events (id, ciphertext, iv) values ('11111111-1111-1111-1111-111111111111', 'c', repeat('i', 16));
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', false) \gset
insert into public.events (id, ciphertext, iv) values ('22222222-2222-2222-2222-222222222222', 'c', repeat('i', 16));
insert into public.public_events (event_id, name, date_start, date_end, category)
  values ('22222222-2222-2222-2222-222222222222', 'Milik B', '2026-01-01', '2026-01-01', 'Festival');
do $$
declare ok boolean; n int;
begin
  -- B mencoba mengarahkan baris publiknya ke event milik A
  ok := false;
  begin update public.public_events set event_id = '11111111-1111-1111-1111-111111111111';
  exception when insufficient_privilege then ok := true; end;
  perform public.zz_assert(ok, 'B tidak bisa mengarahkan event publiknya ke event milik A');
  -- Update sah tetap berfungsi
  update public.public_events set name = 'Milik B (ubah)'; get diagnostics n = row_count;
  perform public.zz_assert(n = 1, 'B tetap bisa mengubah event publiknya sendiri');
  -- Unggah poster sudah ditutup
  ok := false;
  begin insert into storage.objects (bucket_id, name) values ('posters', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb/e/x.bin');
  exception when insufficient_privilege then ok := true; end;
  perform public.zz_assert(ok, 'unggah ke bucket posters ditutup (fitur poster sudah dihapus)');
end $$;
reset role;
drop function public.zz_assert(boolean, text);
\echo === UJI PENGERASAN LULUS ===
