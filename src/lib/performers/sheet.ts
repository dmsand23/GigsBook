// src/lib/performers/sheet.ts - parser, dedupe, dan pencarian performer dari data Google Sheets.
// Murni (tanpa Next/React/jaringan) agar bisa diuji dengan `tsx` (lihat scripts/performers-selftest.ts).
// Struktur spreadsheet DATABASE_PERFORMER: tiap tab (DB Band Indonesia, DB Solois Indonesia, dst.) punya baris
// judul lalu data. Kolom A = nama performer, "Data Alias" = nama lain/singkatan/catatan, "Link foto" = tidak dipakai.
// Kolom dikenali lewat JUDUL kolom (bukan posisi tetap) supaya tab yang urutan kolomnya berbeda tetap terbaca.

export interface PerformerEntry {
  name: string;
  /** Teks alias mentah (mis. "FSTVLST", "sebelumnya Slap It Out"); boleh kosong. Dipakai untuk pencarian & petunjuk. */
  alias: string;
  /** URL foto (hanya https, langsung ke file gambar); kosong bila tidak ada/tidak valid. Tidak pernah dikirim ke browser. */
  photo: string;
}

const MAX_NAME = 80; // sama dengan maxLength kolom performer di form event
const MAX_ALIAS = 120;
const MAX_URL = 600;

/** Terima hanya URL https tanpa kredensial; selain itu dianggap tidak ada foto. */
export function cleanPhotoUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const v = raw.trim();
  if (!v || v.length > MAX_URL) return '';
  try {
    const u = new URL(v);
    if (u.protocol !== 'https:' || u.username || u.password) return '';
    return u.toString();
  } catch {
    return '';
  }
}

/** Buang karakter kontrol & spasi ganda; potong ke panjang maksimum. */
function clean(raw: unknown, max: number): string {
  if (typeof raw !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return raw.normalize('NFKC').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

/** Kunci pembanding: "KLa Project" = "kla  project". Dipakai untuk dedupe & pencarian. */
export function searchKey(s: string): string {
  return s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('id-ID').replace(/\s+/g, ' ').trim();
}

interface ColumnMap { name: number; alias: number; photo: number }

function detectColumns(header: unknown[]): ColumnMap {
  const cells = header.map((c) => searchKey(typeof c === 'string' ? c : ''));
  const alias = cells.findIndex((c) => /alias/.test(c));
  const named = cells.findIndex((c) => /^(band|solois|performer|artis|artist|nama|name)\b/.test(c) || /\b(band|solois|performer|artis|artist)\b/.test(c));
  const photo = cells.findIndex((c) => /foto|photo|gambar|image/.test(c));
  return { name: named >= 0 ? named : 0, alias, photo };
}

/** Ubah isi satu tab (baris pertama = judul kolom) menjadi daftar performer. Baris kosong dilewati. */
export function parseTab(rows: unknown[][]): PerformerEntry[] {
  if (!Array.isArray(rows) || rows.length < 2) return [];
  const cols = detectColumns(Array.isArray(rows[0]) ? rows[0] : []);
  const out: PerformerEntry[] = [];
  for (const row of rows.slice(1)) {
    if (!Array.isArray(row)) continue;
    const name = clean(row[cols.name], MAX_NAME);
    if (!name) continue;
    out.push({
      name,
      alias: cols.alias >= 0 ? clean(row[cols.alias], MAX_ALIAS) : '',
      photo: cols.photo >= 0 ? cleanPhotoUrl(row[cols.photo]) : '',
    });
  }
  return out;
}

/** Gabungkan banyak tab; nama sama (tanpa peduli huruf besar/kecil & spasi) hanya muncul sekali, alias digabung. */
export function dedupePerformers(lists: PerformerEntry[][]): PerformerEntry[] {
  const map = new Map<string, PerformerEntry>();
  for (const list of lists) {
    for (const e of list) {
      const key = searchKey(e.name);
      if (!key) continue;
      const prev = map.get(key);
      if (!prev) { map.set(key, { ...e }); continue; }
      if (e.photo && !prev.photo) prev.photo = e.photo;
      if (e.alias && !prev.alias) prev.alias = e.alias;
      else if (e.alias && !searchKey(prev.alias).includes(searchKey(e.alias))) prev.alias = `${prev.alias}; ${e.alias}`.slice(0, MAX_ALIAS);
    }
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'id-ID'));
}

/** Cari performer: nama diawali kueri > kata dalam nama diawali kueri > nama memuat kueri > alias memuat kueri. */
export function searchPerformers(entries: PerformerEntry[], query: string, limit = 8): PerformerEntry[] {
  const q = searchKey(query);
  if (!q) return [];
  const scored: { e: PerformerEntry; score: number }[] = [];
  for (const e of entries) {
    const n = searchKey(e.name);
    let score = 0;
    if (n === q) score = 5;
    else if (n.startsWith(q)) score = 4;
    else if (n.split(/[\s\-/.&]+/).some((w) => w.startsWith(q))) score = 3;
    else if (n.includes(q)) score = 2;
    else if (e.alias && searchKey(e.alias).includes(q)) score = 1;
    if (score) scored.push({ e, score });
  }
  scored.sort((a, b) => b.score - a.score || a.e.name.length - b.e.name.length || a.e.name.localeCompare(b.e.name, 'id-ID'));
  return scored.slice(0, limit).map((s) => s.e);
}

/** Cari satu performer berdasarkan nama persis (tanpa peduli huruf besar/kecil & spasi). */
export function findPerformer(entries: PerformerEntry[], name: string): PerformerEntry | undefined {
  const key = searchKey(name);
  return key ? entries.find((e) => searchKey(e.name) === key) : undefined;
}
