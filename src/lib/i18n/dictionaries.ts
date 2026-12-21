// src/lib/i18n/dictionaries.ts - kamus bahasa yang tertanam di website (murni, tanpa React,
// aman dipakai komponen server, route API, dan lib).
//
// EDIT TEKS BAHASA DI FILE JSON INI:
//   - Indonesia : src/lib/i18n/locales/id.json
//   - English   : src/lib/i18n/locales/en.json
import en from './locales/en.json';
import id from './locales/id.json';

export type Language = 'id' | 'en';

/** Bahasa bawaan website sebelum toggle pernah diganti. */
export const DEFAULT_LANGUAGE: Language = 'id';
/** Pilihan bahasa diingat di browser ini (localStorage + cookie), bukan per akun. */
export const LANGUAGE_STORAGE_KEY = 'gigsbook-language';
export const LANGUAGE_COOKIE = 'gigsbook-language';

/** Bentuk kamus bahasa; id.json adalah acuan strukturnya. */
export type Dictionary = typeof id;

export const DICTIONARIES: Record<Language, Dictionary> = {
  id,
  // en.json wajib punya kunci yang persis sama dengan id.json.
  // Kalau ada kunci yang kurang/lebih, `npm run test:i18n` akan gagal.
  en: en as Dictionary,
};

export const LANGUAGES: { value: Language; label: string; locale: string }[] = [
  { value: 'id', label: 'Indonesia', locale: 'id-ID' },
  { value: 'en', label: 'English', locale: 'en-US' },
];

export function isLanguage(value: unknown): value is Language {
  return value === 'id' || value === 'en';
}

export function localeOf(language: Language): string {
  return language === 'en' ? 'en-US' : 'id-ID';
}

/** Isi placeholder {nama} di teks kamus, mis. fill('Halo, {name}', { name: 'Dim' }). */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}

/**
 * Bahasa aktif saat ini untuk kode non-React (lib, format tanggal, pesan error).
 * Di browser dibaca dari pilihan toggle; di server tidak ada pilihan, jadi bawaan.
 * Komponen React sebaiknya memakai useLanguage() agar ikut render ulang saat toggle diganti.
 */
export function currentLanguage(): Language {
  if (typeof window === 'undefined') return DEFAULT_LANGUAGE;
  try {
    const stored = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (isLanguage(stored)) return stored;
  } catch {
    /* penyimpanan lokal tidak tersedia */
  }
  return isLanguage(document.documentElement.lang) ? document.documentElement.lang : DEFAULT_LANGUAGE;
}

export function currentT(): Dictionary {
  return DICTIONARIES[currentLanguage()];
}

export function currentLocale(): string {
  return localeOf(currentLanguage());
}
