// src/lib/settings.ts
export type ThemePref = 'light' | 'dark' | 'system';
export type AccentName = 'violet' | 'blue' | 'green' | 'orange' | 'pink';
export type UiSize = 'small' | 'normal' | 'large';

export interface UserSettings {
  theme: ThemePref;
  accent: AccentName;
  ui_size: UiSize;
}

export const DEFAULT_SETTINGS: UserSettings = { theme: 'system', accent: 'violet', ui_size: 'normal' };
export const ACCENTS: AccentName[] = ['violet', 'blue', 'green', 'orange', 'pink'];
const STORAGE_KEY = 'met-settings';

export function parseSettings(raw: unknown): UserSettings {
  const r = (raw ?? {}) as Partial<Record<keyof UserSettings, unknown>>;
  return {
    theme: r.theme === 'light' || r.theme === 'dark' || r.theme === 'system' ? r.theme : DEFAULT_SETTINGS.theme,
    accent: ACCENTS.includes(r.accent as AccentName) ? (r.accent as AccentName) : DEFAULT_SETTINGS.accent,
    ui_size:
      r.ui_size === 'small' || r.ui_size === 'normal' || r.ui_size === 'large'
        ? r.ui_size
        : DEFAULT_SETTINGS.ui_size,
  };
}

export function readCachedSettings(): UserSettings | null {
  try {
    const text = localStorage.getItem(STORAGE_KEY);
    return text ? parseSettings(JSON.parse(text)) : null;
  } catch {
    return null;
  }
}

export function applySettings(s: UserSettings) {
  const d = document.documentElement;
  const dark = s.theme === 'dark' || (s.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  d.dataset.theme = dark ? 'dark' : 'light';
  d.dataset.accent = s.accent;
  d.dataset.size = s.ui_size;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    /* penyimpanan lokal tidak tersedia: abaikan */
  }
}

/** Dijalankan sebelum render pertama agar tidak berkedip (flash) saat memuat halaman.
 *  Bahasa website (bukan per akun) dibaca dari 'gigsbook-language'; kamusnya di src/lib/i18n/. */
export const SETTINGS_BOOT_SCRIPT = `(function(){try{var s=JSON.parse(localStorage.getItem('${STORAGE_KEY}')||'{}');var d=document.documentElement;var t=s.theme||'system';var dark=t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);d.dataset.theme=dark?'dark':'light';d.dataset.accent=s.accent||'violet';d.dataset.size=s.ui_size||'normal';var l=localStorage.getItem('gigsbook-language');d.dataset.language=l==='en'?'en':'id';d.lang=d.dataset.language;}catch(e){}})();`;
