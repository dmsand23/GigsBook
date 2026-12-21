# Database bahasa (i18n)

Semua teks bahasa yang sudah tersambung ke UI disimpan di dua file JSON ini.
Edit file ini saja kalau mau mengganti kata/terjemahan — tidak perlu menyentuh kode komponen.

| Bahasa | File yang diedit |
|---|---|
| Indonesia | `src/lib/i18n/locales/id.json` |
| English | `src/lib/i18n/locales/en.json` |

Toggle-nya ada di **Pengaturan → Bahasa** (`src/components/settings/language-section.tsx`).
Bahasa ini **tertanam di website**: kamusnya ikut ter-bundle bersama kode dan sama
untuk semua pengguna — tidak ada kolom bahasa di database dan tidak beda per akun.
Toggle hanya memilih kamus mana yang dipakai, dan pilihan itu diingat di browser
ini (`localStorage` + cookie `gigsbook-language`) supaya tidak reset saat refresh
dan halaman server (profil publik, metadata, pesan API lokasi) ikut bahasa yang sama.

## Aturan edit

1. **Kunci (key) harus sama persis di kedua file.** Mengganti teksnya bebas,
   tapi jangan menghapus/menambah kunci di satu file saja.
2. Placeholder ditulis `{nama}`, misalnya `"Halo, {name}. "`.
   Nama placeholder harus sama di kedua bahasa.
3. Setelah edit, cek dengan:

   ```bash
   npm run test:i18n
   ```

   Tes ini gagal kalau ada kunci atau placeholder yang tidak sepasang.

## Menambah teks baru

1. Tambah kunci baru di **kedua** file, di grup yang sama, misalnya di `common`:

   ```json
   "common": { "retry": "Coba lagi" }
   ```

   ```json
   "common": { "retry": "Try again" }
   ```

2. Pakai di komponen client:

   ```tsx
   import { fill, useLanguage } from '@/lib/i18n';

   const { t } = useLanguage();
   return <button>{t.common.retry}</button>;
   // Teks berplaceholder: fill(t.pages.dashboardGreeting, { name })
   ```

Seluruh teks UI website memakai kamus ini: navigasi, dashboard, daftar/detail
event, form event, statistik, performer, semua bagian Pengaturan, login/daftar,
Vault, profil publik, pesan toast/error, label kategori/periode/refund, nama
bulan, format tanggal & mata uang, header CSV, dan isi file Recovery Key.
Yang memang tidak diterjemahkan: nama brand GigsBook, data yang kamu isi sendiri
(nama event, performer, venue, catatan, kategori buatanmu), atribusi penyedia
lokasi (Google/OpenStreetMap), dan nilai data tersimpan (kategori bawaan tetap
tersimpan sebagai nilai Indonesia di payload terenkripsi; yang diterjemahkan
hanya tampilannya, jadi data lama tetap cocok).
