-- GigsBook: pengerasan keamanan (opsional, aman dijalankan ulang).
-- Jalankan di Supabase Dashboard > SQL Editor SETELAH 0001 dan 0002. Tidak mengubah/menghapus data apa pun.
--
-- 1) public_events: pada UPDATE, event yang dirujuk wajib milik sendiri (sebelumnya hanya dicek saat INSERT).
-- 2) Storage "posters": fitur poster sudah dihapus dari aplikasi, jadi hak UNGGAH/UBAH ditutup agar akun terdaftar
--    tidak bisa memenuhi kuota storage gratis dengan berkas sembarang. Hak LIHAT dan HAPUS dipertahankan
--    (berkas lama, bila ada, tetap bisa dibersihkan pemiliknya).
--    Bila fitur poster kelak dihidupkan lagi, buat ulang kedua kebijakan itu (lihat 0001_init.sql).

-- 1) ---------------------------------------------------------------------------------------------------------
drop policy if exists public_events_update_own on public.public_events;
create policy public_events_update_own on public.public_events for update to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.events e where e.id = event_id and e.user_id = (select auth.uid()))
  );

-- 2) ---------------------------------------------------------------------------------------------------------
drop policy if exists posters_insert_own on storage.objects;
drop policy if exists posters_update_own on storage.objects;
