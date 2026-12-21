# GigsBook: Laporan Audit Keamanan (21 Desember 2026)

**Cakupan.** Audit statis seluruh repository + pengujian lokal (TypeScript, ESLint, build produksi, 9 self-test, uji RLS di PostgreSQL sungguhan, uji browser Chromium terhadap build produksi). **Tidak ada konfigurasi produksi yang diubah**, dan tidak ada kunci/password/secret yang diminta atau dibaca. Dashboard Supabase, Brevo, Vercel, dan Google Cloud **tidak bisa saya periksa langsung**; bagian itu berupa daftar periksa untuk pemilik.

**Penting:** laporan ini bukan jaminan keamanan 100%. Ia menunjukkan apa yang ditemukan dan diuji pada kode yang diunggah, per tanggal di atas.

## A. Sudah diperbaiki di kode (aktif setelah di-deploy)

| Temuan | Tingkat risiko | Status | Perbaikan |
|---|---|---|---|
| CSP mengizinkan `script-src 'unsafe-inline'` sehingga skrip hasil XSS bisa jalan | Medium | Fixed | CSP ber-nonce acak per permintaan (`src/middleware.ts`, `src/lib/csp.ts`); tanpa `unsafe-inline`/`unsafe-eval` untuk skrip. Diuji di Chromium: halaman terhidrasi normal, skrip/handler suntikan diblokir |
| Open redirect di `/auth/callback?next=` (`/\evil.com` lolos filter lama dan ditafsirkan browser sebagai situs lain; berguna untuk phishing lewat tautan email) | Medium | Fixed | Validasi baru `src/lib/safe-redirect.ts` + 20-an kasus uji; diuji di browser |
| Sesi di perangkat lain tidak dicabut setelah ganti/reset password | Medium | Fixed | Setelah password berubah, sesi lain dicabut (`signOut({scope:'others'})`); sesi aktif tetap |
| Tidak ada `package-lock.json`: versi paket bisa berbeda tiap build (risiko supply chain) | Medium | Fixed | Lockfile ditambahkan (Next 15.5.31, React 19.3.1, Supabase JS 2.120.1) |
| `postcss` bawaan Next rentan (advisory; hanya saat build) | Low | Fixed | `overrides` ke postcss 8.5.35; build + CSS diuji |
| `/api/places`: penelepon tanpa login bisa memaksa server terus menghubungi Supabase Auth | Low | Fixed | Pembatas kegagalan per IP + batas panjang token (upaya terbaik, per instance) |
| Header kurang: COOP, `upgrade-insecure-requests`, Permissions-Policy sempit | Low | Fixed | Ditambahkan di `next.config.ts` / CSP |
| `/u/<username>` dengan URL ter-encode rusak berpotensi melempar galat | Low | Fixed | Penanganan galat; hasilnya "tidak ditemukan" |
| `public_events` UPDATE tidak memeriksa kepemilikan `event_id`; kebijakan unggah poster masih terbuka padahal fitur poster dihapus (akun terdaftar bisa menghabiskan kuota storage gratis) | Low | Fixed (file migrasi siap, **belum dijalankan**) | `supabase/migrations/0003_security_hardening.sql`; diuji di PostgreSQL |

## B. Belum diperbaiki

| Temuan | Tingkat risiko | Status | Penjelasan |
|---|---|---|---|
| `zod` 3.x: advisory memory-exhaustion pada koleksi sangat besar | Low | Unfixed | `zod` hanya dipakai di browser untuk data milik sendiri; tidak ada input anonim ke server. Perbaikan = migrasi ke zod 4 (perubahan besar), sebaiknya tugas terpisah |
| Kunci data (DEK, non-extractable) disimpan di IndexedDB selama 1 jam | Low | Unfixed | Disengaja demi kenyamanan; jika ada XSS, kunci bisa dipakai selama masa itu. CSP ber-nonce mengurangi risikonya. TTL bisa diperpendek bila mau |
| Passphrase Vault: minimal 12 karakter tanpa pengukur kekuatan; PBKDF2-SHA256 600.000 iterasi (batas minimum OWASP) | Medium | Unfixed | Data terenkripsi hanya sekuat passphrase bila database bocor. Perbaikan butuh perubahan UI (pengukur kekuatan) dan, untuk Argon2id, migrasi data terenkripsi yang aman. Saya tidak mengubah enkripsi tanpa migrasi |
| Token sesi Supabase di cookie yang bisa dibaca JavaScript | Low | Unfixed | Bawaan arsitektur `@supabase/ssr` di sisi klien; dimitigasi CSP |
| Pembatas laju `/api/places` ada di memori per instance serverless | Low | Unfixed | Hanya "upaya terbaik". Batas keras ada di kuota Google Cloud dan Vercel WAF (lihat C) |
| Tidak ada penghapusan akun mandiri | Medium (privasi) | Unfixed | Klien tidak boleh menghapus pengguna Auth; butuh fungsi server dengan kunci rahasia baru. Perlu keputusan pemilik |
| Username profil publik: tanpa moderasi/pelaporan; `username_available` bisa dipakai pengguna login untuk menebak username | Low | Unfixed | Risiko penyalahgunaan konten/peniruan kecil pada skala saat ini |
| `style-src 'unsafe-inline'` | Low | Unfixed | Diperlukan React/Next; risiko jauh di bawah skrip |

## C. Perlu konfigurasi dashboard (silakan dicek; tidak bisa saya verifikasi)

| Temuan | Tingkat risiko | Status | Penjelasan |
|---|---|---|---|
| Supabase Auth: *Confirm email* aktif; kebijakan password 8+ dengan huruf besar/kecil/angka/simbol | High bila salah | Unfixed (belum diverifikasi) | Sesuai `DEPLOYMENT.md` bagian 3 |
| Supabase URL Configuration: *Redirect URLs* hanya domain produksi + localhost, **tanpa wildcard** (mis. `*.vercel.app/**`) | High bila salah | Unfixed (belum diverifikasi) | Wildcard memungkinkan pembajakan tautan verifikasi/reset |
| Supabase: semua 5 tabel berlabel RLS aktif, bucket `posters` Private | High bila salah | Unfixed (belum diverifikasi) | Di Table Editor/Storage |
| Supabase Auth: tinjau *Rate Limits*, masa berlaku OTP/tautan email, dan opsi "Secure password change"/reautentikasi | Medium | Unfixed | Menekan brute force dan penyalahgunaan email |
| CAPTCHA (Cloudflare Turnstile/hCaptcha) untuk daftar/login/reset | Medium | Unfixed | Perlu dashboard **dan** perubahan kode serta CSP; saya tidak mengaktifkannya sendiri agar login tidak rusak |
| Brevo SMTP: SPF, DKIM, DMARC pada domain pengirim; 2FA akun Brevo; kunci SMTP khusus (bukan kunci utama) | Medium | Unfixed (belum diverifikasi) | Mencegah email verifikasi dipalsukan/masuk spam. Konfigurasi email yang berjalan tidak saya ubah |
| Vercel: aktifkan Deployment Protection untuk Preview; tandai `GOOGLE_MAPS_API_KEY` sebagai *Sensitive*; batasi ke Production bila Preview tidak perlu; pertimbangkan aturan WAF rate limit untuk `/api/places` | Medium | Unfixed (belum diverifikasi) | Preview memakai database yang sama bila env Preview diisi |
| Google Cloud: key dibatasi ke Places API (New), kuota harian rendah, budget alert | Medium | Unfixed (belum diverifikasi) | Batas keras biaya |
| 2FA di akun GitHub, Vercel, Supabase; repository GitHub private | High bila salah | Unfixed (belum diverifikasi) | Akun pemilik adalah titik serang terbesar |

## D. Perlu tindakan manual pemilik

| Temuan | Tingkat risiko | Status | Penjelasan |
|---|---|---|---|
| Menjalankan `0003_security_hardening.sql` di Supabase SQL Editor | Low | Unfixed sampai dijalankan | Salin-tempel satu berkas; aman diulang; tidak menyentuh data |
| Men-deploy kode hasil audit | Medium | Unfixed sampai dideploy | Unggah isi folder ke GitHub; Vercel otomatis build. Setelah live, cek `https://gigsbook.vercel.app/login`: header `content-security-policy` harus memuat `nonce-` dan tanpa `unsafe-inline` pada script-src |
| Keputusan: apakah halaman `/u/<username>` boleh diindeks mesin pencari (saat ini boleh) | Low (privasi) | Unfixed | Memuat venue/tanggal kehadiran yang sengaja dibagikan pengguna |
| Bila ada kunci/password pernah tertempel di chat, screenshot, atau commit: putar (rotate) | — | — | Tidak ditemukan satu pun rahasia di repository maupun bundel klien |

## Yang diperiksa dan dinilai baik
- **RLS & isolasi data:** 5 tabel RLS aktif, `anon` tanpa akses langsung, `user_id` terikat `auth.uid()`; 28 uji isolasi + 17 uji profil publik + uji pengerasan, semuanya lulus (PostgreSQL 16, juga setelah migrasi 0003).
- **IDOR/SQL injection:** semua akses lewat PostgREST + RLS; tidak ada SQL mentah; fungsi `SECURITY DEFINER` memakai `search_path=''` dan parameter. Tidak ada server action; satu API route (GET, token Bearer divalidasi Supabase).
- **CSRF:** tidak ada endpoint berubah-status yang memakai cookie; permintaan membawa token di header.
- **XSS:** tidak ada `innerHTML` selain skrip tema konstan; React meng-escape output; ekspor CSV menetralkan rumus.
- **Enkripsi:** AES-256-GCM dengan AAD (event terikat ke pemilik+id), KEK PBKDF2 600k iterasi, batas iterasi di klien (server tak bisa menurunkan), Recovery Key 256-bit acak; tidak ada passphrase/DEK yang dikirim ke server.
- **Secret:** tidak ada `service_role`/secret di kode, di zip, maupun di bundel klien; hanya URL + publishable key Supabase (publik by design). `.env*` di-ignore.
- **Reset password/verifikasi email:** alur PKCE, pesan tidak membocorkan keberadaan email, tautan `next` kini divalidasi.

## Hasil pengujian
TypeScript: 0 error · ESLint: 0 error (1 peringatan kecil lama) · Build produksi: sukses · Self-test: crypto, draft, backup, places, session, public, i18n, password, security semuanya lulus · `npm audit` produksi: tersisa 1 (zod, lihat B).
*Catatan:* build di lingkungan uji memakai font tiruan karena tidak ada akses ke Google Fonts; di Vercel font diunduh seperti biasa.
