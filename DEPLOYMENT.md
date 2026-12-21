# GigsBook: Panduan Deployment & Pengujian

Semua langkah memakai layanan gratis: GitHub, Supabase (Free), Vercel (Hobby).

## 0. Prasyarat
- Node.js 20+ dan Git terpasang. Akun GitHub, Supabase, dan Vercel.
- Proyek Next.js sudah berisi semua file dari Phase 1-4 (`src/`, `supabase/`, `scripts/`, `next.config.ts`, `.env.example`).
- Dependensi: `npm i zod lucide-react @supabase/supabase-js @supabase/ssr` dan `npm i -D tsx`.

## 1. Repository GitHub
1. Buat repository baru di GitHub (boleh **private**).
2. Pastikan `.gitignore` bawaan Next.js berisi `.env*`. Tambahkan baris `!.env.example` di bawahnya agar contoh env tetap ikut ter-commit (file itu tidak berisi rahasia).
3. Di folder proyek:
   ```bash
   git init
   git add .
   git status        # pastikan TIDAK ada .env.local di daftar
   git commit -m "GigsBook"
   git branch -M main
   git remote add origin https://github.com/<username>/<repo>.git
   git push -u origin main
   ```

## 2. Database Supabase
1. supabase.com > **New project**. Simpan database password (tidak dipakai aplikasi, tapi jangan hilang).
2. **SQL Editor** > New query > tempel seluruh isi `supabase/migrations/0001_init.sql` > Run. Harus berhasil tanpa error.
3. Jalankan juga `supabase/migrations/0002_public_profiles.sql` (query baru > tempel > Run). Ini menambah `public_profiles`, `public_events`, dan fungsi baca publik untuk halaman `/u/<username>`. Wajib agar fitur profil publik berfungsi; tanpa ini bagian *Profil publik* di Settings menampilkan galat.
4. Periksa di **Table Editor**: `profiles`, `events`, `user_settings` (dan `public_profiles`, `public_events`) ada dan berlabel RLS aktif. Di **Storage** ada bucket `posters` (Private).

## 3. Konfigurasi Authentication (penting)
Authentication > ...
- **Sign In / Providers > Email**: aktifkan *Confirm email*. Set *Minimum password length* **8** dan *Password Requirements* **huruf kecil, huruf besar, angka, dan simbol** (harus sama dengan aturan di aplikasi: `src/lib/password-policy.ts`). Klik Save.
- **URL Configuration**: *Site URL* = URL produksi Vercel (isi setelah langkah 5). *Redirect URLs* tambahkan:
  - `http://localhost:3000/auth/callback`
  - `https://<domain-vercel-kamu>/auth/callback`
- **Ganti email** (Pengaturan → Email): memakai alur bawaan Supabase dan *Redirect URL* `/auth/callback` yang sama (tidak perlu URL tambahan). Di **Sign In / Providers > Email**, opsi *Secure email change* (default aktif) membuat tautan konfirmasi dikirim ke email lama **dan** baru; keduanya harus dibuka. Teks emailnya bisa diubah di **Authentication > Email Templates > Change Email Address**. Email tidak dipakai sebagai kunci enkripsi, jadi data dan passphrase Vault tidak terpengaruh.
- **SMTP (wajib untuk pengguna sungguhan)**: email bawaan Supabase hanya untuk uji coba, dibatasi **2 email per jam** dan hanya ke anggota tim proyekmu. Aktifkan *Custom SMTP* di Authentication > SMTP Settings dengan penyedia yang punya free tier (mis. Resend atau Brevo). Setelah aktif, batas email per jam bisa kamu atur sendiri di bagian Rate Limits.

## 4. Environment variables
Salin `.env.example` menjadi `.env.local` dan isi dari Supabase > Project Settings > API:
```
NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable key atau anon key>
GOOGLE_MAPS_API_KEY=<opsional: key Google Places, lihat 4a>
PERFORMER_SHEET_ID=1BvRzvJfVQjgn4qq14icLKMqTASilCN36   # database performer, lihat 4b
GOOGLE_SHEETS_API_KEY=<key Google Sheets API, server-only, lihat 4b>
# PERFORMER_SHEET_TABS=DB Band Indonesia,DB Solois Indonesia   # opsional; kosong = semua tab
```
- Hanya kunci **publik**. **Jangan pernah** memakai `service_role`/secret key di proyek ini; aplikasi tidak membutuhkannya.
- Variabel berawalan `NEXT_PUBLIC_` memang terlihat di browser. Aman karena RLS yang melindungi data.

Uji lokal:
```bash
npm run dev      # http://localhost:3000
```

### 4a. Pencarian lokasi (Google Places, free tier)
Pencarian venue memakai route server `/api/places`. Tanpa `GOOGLE_MAPS_API_KEY`, route memakai Photon (OpenStreetMap) sebagai cadangan, tetapi banyak venue lokal (mis. "Tuban Sport Center") tidak terdaftar di sana. Untuk hasil lengkap:
1. console.cloud.google.com > buat/pilih project > **APIs & Services > Library** > aktifkan **Places API (New)**.
2. **Billing**: akun penagihan harus terhubung (kartu diperlukan), tetapi SKU *Autocomplete Requests* punya kuota gratis 10.000 permintaan per bulan (periksa tabel harga terbaru Google). Untuk pemakaian pribadi ini cukup.
3. **APIs & Services > Credentials > Create credentials > API key**. Di *API restrictions* pilih **Restrict key > Places API (New)**. (Pembatasan IP tidak praktis karena IP Vercel berubah-ubah; key ini hanya dipakai di server, tidak pernah dikirim ke browser.)
4. Pasang batas keras: **APIs & Services > Places API (New) > Quotas & System limits** > turunkan kuota *Autocomplete requests per day* (mis. 300) agar tagihan tidak mungkin membengkak. Tambahkan juga **Budget alert** di Billing.
5. Vercel > Project > Settings > Environment Variables > `GOOGLE_MAPS_API_KEY` (Production, dan Preview bila perlu) > **Redeploy**.
6. Pemecahan masalah: buka Vercel > Logs, cari `[api/places]`. Status 403 = key salah/Places API (New) belum diaktifkan/billing belum aktif; 429 = kuota habis.

Privasi: yang dikirim ke Google/Photon hanya teks pencarian yang diketik di kolom venue, lewat server aplikasi (tanpa identitas pengguna).

### 4b. Autocomplete performer (Google Sheets)
Nama performer di form event diambil dari spreadsheet **DATABASE_PERFORMER** lewat route server `/api/performers` (butuh login). Browser hanya menerima maksimal 8 nama yang cocok, bukan seluruh database, dan API key tidak pernah dikirim ke browser. Data di-cache di server 5 menit, jadi perubahan di spreadsheet muncul dalam hitungan menit tanpa redeploy.
1. Spreadsheet **harus berformat Google Sheets asli**. Bila di Drive namanya masih berakhiran `.xlsx` (mode kompatibilitas Office), buka lalu **File > Save as Google Sheets**, dan pakai ID file hasil konversi itu. Sheets API menolak file `.xlsx` mentah.
2. Bagikan: **Share > General access > Anyone with the link > Viewer** (API key hanya bisa membaca sheet yang bisa dilihat publik). Jangan beri akses Editor.
3. console.cloud.google.com > **APIs & Services > Library** > aktifkan **Google Sheets API** (gratis).
4. **Credentials > Create credentials > API key** > *API restrictions* > **Restrict key > Google Sheets API**.
5. Vercel > Environment Variables: `PERFORMER_SHEET_ID` (bagian antara `/d/` dan `/edit` pada URL) dan `GOOGLE_SHEETS_API_KEY` (tandai *Sensitive*) > **Redeploy**.
6. Struktur yang dibaca: baris 1 = judul kolom. Kolom nama dikenali dari judul (mis. *Band Indonesia*, *Solois…*, *Performer*; bila tidak ada yang cocok dipakai kolom A), kolom alias dari judul yang memuat "alias". Kolom foto dikenali dari judul yang memuat "foto"/"photo". Nama sama antar-tab ditampilkan sekali.
7. Pemecahan masalah: Vercel > Logs, cari `[api/performers]`. 403 = key salah/Sheets API belum aktif; 404/400 = ID salah atau file masih `.xlsx`; `not_configured` = variabel env belum diisi. Saat gagal, form tetap bisa diisi manual (saran memakai riwayat performer milikmu sendiri).
8. **Foto performer.** Isi kolom *Link foto* dengan link yang bila dibuka langsung menampilkan gambar `.jpg/.png/.webp` (mis. cover Spotify `i.scdn.co`, Wikimedia Commons). Hanya `https`; tipe gambar raster, maks. ±1,5 MB. Foto tampil di saran autocomplete, baris performer di form event, dan halaman Performer; tanpa foto atau link tidak valid = tampil inisial. Foto diambil server lewat `/api/performers/photo` (browser hanya mengirim nama performer, bukan URL), jadi CSP `img-src` tidak dilonggarkan. Link Google Drive biasa (halaman pratinjau) tidak akan terbaca sebagai gambar.

## 5. Deploy ke Vercel
1. vercel.com > **Add New > Project** > impor repository GitHub tadi.
2. Framework: Next.js (otomatis). Di **Environment Variables** isi dua variabel di atas untuk Production (dan Preview).
3. **Deploy**. Setelah selesai, catat domain-nya (`https://xxx.vercel.app`).
4. Kembali ke Supabase > Authentication > URL Configuration: isi *Site URL* dan *Redirect URLs* dengan domain itu (langkah 3).
5. Setiap `git push` ke `main` otomatis men-deploy ulang.

> **Ketentuan Vercel Hobby:** paket gratis dibatasi untuk penggunaan **pribadi dan non-komersial**. Selama aplikasi tidak dimonetisasi (tanpa iklan, langganan, atau layanan berbayar), ini sesuai. Jika kelak ingin menarik biaya, perlu upgrade ke Pro (atau pindah hosting).

## 6. Uji otomatis (dijalankan sebelum deploy)
```bash
npx tsx scripts/crypto-selftest.ts   # enkripsi, Vault, recovery, anti-tamper
npx tsx scripts/draft-selftest.ts    # form, pajak, total biaya
npx tsx scripts/backup-selftest.ts   # statistik, backup terenkripsi, CSV
npx tsc --noEmit && npm run build
```

### Uji RLS lokal di Postgres biasa (opsional)
Membuktikan kebijakan isolasi data terhadap Postgres sungguhan, tanpa menyentuh proyek Supabase:
```bash
createdb rlstest
psql -v ON_ERROR_STOP=1 -d rlstest -f supabase/tests/mock_supabase.sql -f supabase/migrations/0001_init.sql
psql -d rlstest -f supabase/tests/rls_isolation_test.sql   # akhir: "SEMUA UJI ISOLASI LULUS"
```
`mock_supabase.sql` hanya meniru skema Supabase; **jangan** dijalankan di proyek Supabase sungguhan.

## 7. Uji manual setelah deploy (centang satu per satu)

**Register & login**
- [ ] Header menampilkan logo GigsBook di desktop dan mobile; tab browser memakai favicon GigsBook dan judul "GigsBook – Music Event Recap".
- [ ] Tambah event: ketik "Tuban Sport Center" di Venue; daftar rekomendasi muncul, pilih salah satu, nama + alamat + kota terisi. Ketik nama ngawur: muncul "Tidak ada lokasi yang cocok" dan opsi lokasi manual.
- [ ] Daftar dengan email A. Email verifikasi masuk (cek spam). Klik tautan, lalu masuk ke aplikasi.
- [ ] Salah password menampilkan pesan umum, bukan membocorkan apakah email terdaftar.
- [ ] Forgot password mengirim email; tautan membuka halaman password baru; login dengan password baru berhasil.
- [ ] Pengaturan → Email: ganti ke email B dengan password login yang benar. Password salah ditolak. Muncul pesan "Menunggu konfirmasi"; buka tautan di email (lama dan baru bila diminta), lalu masuk dengan email baru. Email yang sudah dipakai akun lain menampilkan pesan umum.
- [ ] Pengaturan → Password login: password lama salah ditolak; password baru yang kurang dari 8 karakter atau tanpa huruf besar/kecil/angka/simbol ditolak; ganti berhasil lalu logout dan login dengan password baru. "Kirim tautan reset" mengirim email; tautannya membuka halaman password baru.
- [ ] Setelah login pertama, kamu diarahkan ke pembuatan passphrase Vault, lalu Recovery Key.

**Penyimpanan data**
- [ ] Tambah event lengkap (poster, 2 tiket dengan pajak, 3 performer, rundown, setlist, akomodasi). Total di bar bawah sama dengan halaman detail.
- [ ] **Refresh halaman**: Vault tetap terbuka (tanpa passphrase) selama 1 jam sejak passphrase terakhir dimasukkan. Tutup dan buka kembali browser: tetap terbuka. Klik **Kunci Vault** lalu refresh: passphrase diminta lagi.
- [ ] Masa berlaku: di DevTools > Application > IndexedDB > `gigsbook-vault` > `session`, ubah `expiresAt` ke masa lalu lalu refresh: Vault terkunci dan rekaman dihapus. (Rekaman tidak berisi passphrase; `key` adalah CryptoKey non-extractable.)
- [ ] Passphrase salah: ditolak dan tidak ada rekaman `session` yang dibuat.
- [ ] Edit event (ganti poster, hapus satu performer): statistik dan halaman Performers ikut berubah.
- [ ] Duplikasi event (poster ikut tersalin) dan hapus event.
- [ ] Tema, aksen, dan ukuran tampilan tetap berlaku setelah logout lalu login kembali.

**Profil publik**
- [ ] Settings > Profil publik: username `ab` ditolak, `admin` ditolak, `Budi_Gigs` menjadi `budi_gigs`. Akun lain memakai username yang sama: "sudah dipakai".
- [ ] Buat profil, buka `/u/<username>` di jendela samaran (tanpa login): halaman tampil tanpa event. Buka detail event berstatus Hadir > **Bagikan ke publik**, muat ulang halaman publik: event muncul **tanpa** harga/biaya/catatan/alamat.
- [ ] Edit event yang dibagikan (ganti venue): halaman publik ikut berubah. Ubah statusnya menjadi Tidak jadi hadir: event hilang dari halaman publik.
- [ ] **Sembunyikan profil sementara**: halaman publik menjadi "tidak ditemukan"; tampilkan lagi: kembali normal. Hapus profil: username bebas dan `public_events` kosong.
- [ ] Di jendela samaran, buka `https://<project>.supabase.co/rest/v1/public_events` dengan anon key: ditolak (tabel tidak bisa dibaca anon).

**Isolasi data (gunakan 2 akun)**
- [ ] Buat akun B (email berbeda, browser/profil lain). Akun B melihat dashboard **kosong**.
- [ ] Di DevTools akun B, salin URL detail event milik A (`/events/<id-A>`): hasilnya "Event tidak ditemukan".
- [ ] Di Supabase > Table Editor sebagai pemilik proyek: baris `events` hanya berisi `ciphertext` dan `iv` (teks acak), tanpa nama event, tanggal, atau harga.

**Keamanan enkripsi**
- [ ] Table Editor > `events`: tidak ada judul/nama event yang terbaca. `profiles` hanya berisi kunci terbungkus, bukan passphrase.
- [ ] Storage > `posters`: file berekstensi `.bin`; jika diunduh dan dibuka sebagai gambar, tidak terbaca.
- [ ] Buka Vault dengan passphrase salah: ditolak. Dengan Recovery Key + passphrase baru: berhasil dan data lama tetap terbaca.
- [ ] Pengaturan > Keamanan Vault: ganti passphrase, logout, login dengan passphrase baru.
- [ ] Backup terenkripsi diunduh; buka isinya di editor teks: tidak ada teks event. Impor ke akun B: event muncul.
- [ ] DevTools > Network: permintaan ke Supabase hanya membawa `ciphertext`/`iv`, tidak ada nama event.

**Responsif & error**
- [ ] Lebar 375 px (HP): tab bar bawah, tombol + melayang, form dan tabel tidak terpotong (tabel biaya bisa digeser).
- [ ] Mode gelap + tiap warna aksen terbaca jelas.
- [ ] Matikan internet lalu simpan event: muncul pesan error, data form tidak hilang.
- [ ] Halaman kosong (akun baru) menampilkan empty state, bukan angka dummy.

## 8. Memantau batas free tier
- Supabase Dashboard > Usage: database (500 MB), storage (1 GB, **dibagi semua pengguna**), egress, dan MAU.
- Pantau terutama **storage poster**: poster ±250 KB berarti sekitar 4.000-5.000 poster untuk seluruh pengguna. Jika mendekati penuh: turunkan batas ukuran poster atau jadikan opsional.
- Free project Supabase **dijeda setelah sekitar seminggu tanpa aktivitas** dan tidak punya backup otomatis. Pengguna disarankan rutin membuat backup terenkripsi (Settings > Data saya). Untuk mencegah jeda, kamu bisa menjadwalkan permintaan ringan berkala (mis. GitHub Actions cron); ini sebuah workaround, bukan jaminan.

## 9. Konsekuensi zero-knowledge (sampaikan ke pengguna)
- Lupa passphrase **dan** Recovery Key hilang = data tidak bisa dipulihkan, oleh siapa pun termasuk developer.
- Reset password login lewat email tidak memulihkan passphrase Vault.
- Developer tidak bisa membaca isi event, tetapi tetap melihat metadata: jumlah event, waktu dibuat, ukuran data, nama tampilan, dan email.
- Kamu men-deploy kode yang berjalan di browser pengguna. Itu berarti pengguna mempercayai kodenya. Menjaga repository tetap terbuka (open source) dan tanpa skrip pihak ketiga membantu membangun kepercayaan itu.

## 10. Pemecahan masalah
| Gejala | Penyebab umum |
|---|---|
| "email rate limit exceeded" | SMTP bawaan Supabase (2 email/jam). Aktifkan Custom SMTP. |
| Tautan verifikasi gagal / "Tautan tidak valid" | Redirect URL belum didaftarkan, atau tautan dibuka di browser/perangkat berbeda dari saat daftar. |
| Setelah deploy halaman kosong, Console menampilkan pelanggaran CSP | Longgarkan/ubah `csp` di `next.config.ts` sesuai domain yang diblokir. |
| Login berhasil tapi "Gagal memuat profil akun" | Migrasi SQL belum dijalankan, atau env variable salah di Vercel. |
| Poster gagal diunggah | Bucket `posters` belum dibuat (jalankan ulang migrasi) atau file lebih dari 300 KB setelah enkripsi. |

## Catatan perubahan (setelah Phase 5)
- **Fitur poster dihapus.** Kolom `poster_path` dan bucket `posters` di database sengaja dibiarkan (kosong, tidak dipakai), jadi tidak perlu menjalankan SQL apa pun lagi. Abaikan item uji poster di checklist di atas.
- **Tiket:** jumlah selalu 1. Isi *Harga tiket* dan *Total harga* (total final yang dibayar); pajak/biaya = total dikurangi harga tiket, dihitung otomatis. Data lama (pajak persen + jumlah) tetap terbaca.
- **Lokasi:** pencarian lewat route server `/api/places` (butuh login). Prioritas Google Places API (New) bila `GOOGLE_MAPS_API_KEY` diisi (lihat 4a), cadangan Photon/OpenStreetMap tanpa key. Browser tidak lagi menghubungi Photon langsung, sehingga domain itu dihapus dari `connect-src`. Event kini menyimpan `venueAddress` (opsional; event lama tetap valid).
- **Sesi Vault 1 jam:** setelah passphrase benar, kunci data non-extractable disimpan di IndexedDB (bukan passphrase) bersama waktu kedaluwarsa. Refresh/menutup browser tidak meminta passphrase selama < 1 jam; setelah itu, atau setelah *Kunci Vault*/*Keluar*, rekaman dihapus. Karena Vault zero-knowledge, server tidak bisa memvalidasi masa berlaku ini; yang divalidasi server adalah sesi login Supabase + RLS.
- **Nama GigsBook:** nama tampilan, metadata, nama berkas unduhan, README. Penanda format backup tetap `music-event-tracker` agar berkas backup lama masih bisa diimpor.

## 11. Mengganti nama repository menjadi GigsBook (tindakan manual di GitHub/Vercel)
Kode dan dokumentasi sudah memakai nama GigsBook. Yang tidak bisa diubah dari kode:
1. GitHub > repository > **Settings > General > Repository name** > `GigsBook` > Rename. GitHub otomatis mengalihkan URL lama.
2. Di komputer lokal: `git remote set-url origin https://github.com/<username>/GigsBook.git`.
3. Vercel tetap tersambung ke repository setelah rename (cek **Settings > Git** bila deployment otomatis berhenti, lalu sambungkan ulang).
4. Bila nama project Vercel berubah, domain `*.vercel.app` bawaan bisa ikut berubah. Jika ya, perbarui **Supabase > Authentication > URL Configuration** (*Site URL* dan *Redirect URLs* `https://<domain-baru>/auth/callback`), kalau tidak tautan verifikasi/reset email akan gagal.

## 12. Pengerasan keamanan (hasil audit Desember 2026)
Ringkasan lengkap temuan ada di `SECURITY_AUDIT.md`. Yang perlu dilakukan pemilik aplikasi:
1. **Deploy kode ini** (push ke GitHub; Vercel otomatis men-deploy). `package-lock.json` kini ikut di repository agar versi paket selalu sama di setiap build.
2. **Jalankan `supabase/migrations/0003_security_hardening.sql`** di Supabase > SQL Editor (aman dijalankan berulang, tidak menyentuh data). Isinya: pembagian event publik wajib milik sendiri saat UPDATE, dan penutupan unggah poster yang sudah tidak dipakai.
3. **CSP kini ber-nonce** (`src/middleware.ts` + `src/lib/csp.ts`). Bila kelak menambah skrip pihak ketiga (analitik, CAPTCHA, dsb.), domainnya harus didaftarkan di `src/lib/csp.ts`, kalau tidak browser akan memblokirnya.
4. Uji tambahan: `npm run test:security` (pengalihan aman + susunan CSP). Uji RLS tambahan: `supabase/tests/rls_public_test.sql` (setelah 0001+0002) dan `supabase/tests/rls_hardening_test.sql` (setelah 0001+0002+0003), masing-masing di database baru, dengan cara yang sama seperti bagian 6.
