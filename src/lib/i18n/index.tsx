'use client';
// src/lib/i18n/index.tsx - provider bahasa website (bukan per akun/individu).
//
// EDIT TEKS BAHASA DI FILE JSON INI (bukan file ini):
//   - Indonesia : src/lib/i18n/locales/id.json
//   - English   : src/lib/i18n/locales/en.json
// Panduan lengkap: src/lib/i18n/README.md
//
// Kamusnya ikut ter-bundle bersama website dan sama untuk semua pengguna;
// tidak ada kolom bahasa di database dan tidak ada bahasa yang beda per akun.
// Toggle di Pengaturan hanya memilih kamus mana yang dipakai website ini,
// dan pilihan itu diingat di browser ini (localStorage + cookie
// 'gigsbook-language', cookie agar halaman server seperti profil publik
// ikut memakai bahasa yang sama).
//
// Cara pakai di komponen client:
//   const { t, language, setLanguage } = useLanguage();
//   <h1>{t.settings.title}</h1>
//   <p>{fill(t.pages.dashboardGreeting, { name: displayName })}</p>
import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode,
} from 'react';
import {
  DEFAULT_LANGUAGE, DICTIONARIES, LANGUAGE_COOKIE, LANGUAGE_STORAGE_KEY, isLanguage, localeOf,
  type Dictionary, type Language,
} from './dictionaries';

export {
  DEFAULT_LANGUAGE, DICTIONARIES, LANGUAGES, LANGUAGE_COOKIE, LANGUAGE_STORAGE_KEY,
  currentLanguage, currentLocale, currentT, fill, isLanguage, localeOf,
  type Dictionary, type Language,
} from './dictionaries';

interface LanguageValue {
  language: Language;
  /** Tag locale untuk Intl/Date, mis. 'id-ID' atau 'en-US'. */
  locale: string;
  /** Kamus bahasa aktif, mis. t.nav.settings. */
  t: Dictionary;
  setLanguage: (next: Language) => void;
}

const LanguageContext = createContext<LanguageValue | null>(null);

function rememberLanguage(language: Language) {
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    /* penyimpanan lokal tidak tersedia: cookie di bawah tetap mengingatnya */
  }
  document.cookie = `${LANGUAGE_COOKIE}=${language}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
  document.documentElement.lang = language;
  document.documentElement.dataset.language = language;
}

/** Provider bahasa website; dipasang sekali di root layout, berlaku untuk semua halaman. */
export function LanguageProvider({
  children,
  initialLanguage = DEFAULT_LANGUAGE,
}: {
  children: ReactNode;
  /** Dari cookie, dibaca root layout di server agar render pertama sudah benar. */
  initialLanguage?: Language;
}) {
  const [language, setLanguageState] = useState<Language>(initialLanguage);
  const migrated = useRef(false);

  const setLanguage = useCallback((next: Language) => {
    rememberLanguage(next); // sebelum render ulang, agar format tanggal/label lib ikut bahasa baru
    setLanguageState(next);
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dataset.language = language;
    // Migrasi pilihan lama yang hanya ada di localStorage (belum ada cookie).
    if (!migrated.current) {
      migrated.current = true;
      try {
        const stored = localStorage.getItem(LANGUAGE_STORAGE_KEY);
        const hasCookie = document.cookie.split(';').some((c) => c.trim().startsWith(`${LANGUAGE_COOKIE}=`));
        if (!hasCookie && isLanguage(stored) && stored !== language) {
          setLanguage(stored);
          return;
        }
      } catch {
        /* abaikan */
      }
      rememberLanguage(language);
    }
  }, [language, setLanguage]);

  const value = useMemo<LanguageValue>(
    () => ({ language, locale: localeOf(language), t: DICTIONARIES[language], setLanguage }),
    [language, setLanguage],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage harus dipakai di dalam LanguageProvider');
  return ctx;
}
