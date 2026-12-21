# GigsBook

**GigsBook – Music Event Recap.** Catat dan rekap event musik yang pernah kamu hadiri: tiket, performer, rundown, setlist, dan pengeluaran. Data event dienkripsi di perangkatmu (zero-knowledge) sebelum disimpan di Supabase.

Sebelumnya bernama *Music Event Tracker*.

## Teknologi
Next.js 15 (App Router) · React 19 · Tailwind CSS 4 · Supabase (Auth + Postgres + RLS) · Web Crypto (AES-256-GCM, PBKDF2) · font Bricolage Grotesque · deploy di Vercel.

## Menjalankan lokal
```bash
npm install
cp .env.example .env.local   # isi variabel Supabase (dan opsional GOOGLE_MAPS_API_KEY)
npm run dev                  # http://localhost:3000
```

## Environment variables
| Variabel | Wajib | Keterangan |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | ya | URL proyek Supabase |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | ya | publishable/anon key (publik) |
| `GOOGLE_MAPS_API_KEY` | tidak | **server-only**; mengaktifkan pencarian venue lewat Google Places API (New). Tanpa ini dipakai Photon/OpenStreetMap |
| `PERFORMER_SHEET_ID` | untuk autocomplete performer | ID Google Sheets database performer (lihat DEPLOYMENT.md 4b) |
| `GOOGLE_SHEETS_API_KEY` | untuk autocomplete performer | **server-only**; key Google Sheets API yang dibatasi ke Sheets API |
| `PERFORMER_SHEET_TABS` | tidak | nama tab dipisah koma; kosong = semua tab |

## Fitur penting
- **Pencarian lokasi** dengan rekomendasi dinamis, alamat, indikator loading, dan opsi lokasi manual (`/api/places`).
- **Autocomplete performer** dari Google Sheets (`/api/performers`), tanpa duplikat, dengan foto (atau inisial bila tidak ada) dan input manual bila nama tidak ditemukan.
- **Vault** berpassphrase; setelah dibuka, tetap terbuka **1 jam** di perangkat itu (refresh tidak meminta ulang), lalu terkunci otomatis. *Kunci Vault* dan *Keluar* menghapus sesi seketika.
- **Tiket**: tiap tiket punya *Periode pembelian* (Early Bird, Presale 1-3, Reguler, OTS, Beli dari orang lain, Gratis/Undangan) dan *Kategori tiket* (VIP, GA, 3 Day Pass, dst). Statistik menampilkan sebaran periode pembelian.
- **Mode festival**: event multi-hari dan multi-stage. Tiap hari bisa ditandai hadir/tidak, tiap performer dan jadwal rundown bisa diberi hari + stage. Performer di hari yang tidak dihadiri tidak dihitung ditonton.
- **Event batal**: status tersendiri (bukan "Tidak jadi hadir") dengan alasan dan status refund (menunggu, tidak ada, sebagian, penuh). Tidak dihitung sebagai event hadir; uang yang tidak kembali ("uang hangus") dirangkum terpisah di Statistics.
- **Profil publik (@username)**: buat username lalu bagikan event yang kamu hadiri lewat tautan `/u/<username>` (tanpa login untuk pembaca). Yang tampil hanya nama event, tanggal, venue, kota, kategori, dan performer yang ditonton; **biaya, tiket, catatan, rundown, dan setlist tidak pernah dibagikan**. Dibagikan per event (tombol *Bagikan ke publik* di detail event) atau sekaligus di Settings. Salinan publik tidak terenkripsi dan terhapus saat berhenti berbagi.
- Tema, warna aksen, dan ukuran tampilan; backup terenkripsi, JSON, dan CSV.
- **Pengaturan per kategori**: halaman Pengaturan berisi tombol per kategori (Profil, Email, Password login, Profil publik, Bahasa, Tampilan, Kategori event, Keamanan Vault, Data saya); klik salah satu untuk membuka halamannya (`/settings/<kategori>`). **Ganti email** ada di Pengaturan → Email: butuh password login, lalu konfirmasi lewat tautan yang dikirim ke email.
- **Bahasa Indonesia / English** yang tertanam di website (bukan per akun): kamusnya di `src/lib/i18n/locales/id.json` dan `src/lib/i18n/locales/en.json` — edit file itu untuk mengganti teks. Toggle-nya di **Pengaturan → Bahasa**. Panduan: [src/lib/i18n/README.md](./src/lib/i18n/README.md).

## Pengujian
```bash
npm run test:crypto && npm run test:draft && npm run test:backup && npm run test:places && npm run test:session && npm run test:public && npm run test:i18n
npx tsc --noEmit && npm run build
```

Panduan deployment lengkap (Supabase, Vercel, Google Places, ganti nama repository): lihat [DEPLOYMENT.md](./DEPLOYMENT.md).
