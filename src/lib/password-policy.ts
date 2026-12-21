// src/lib/password-policy.ts - aturan password LOGIN (bukan passphrase Vault).
// Harus sama dengan Supabase > Authentication > Sign In / Providers > Email:
//   Minimum password length = 8, Password Requirements = huruf kecil, huruf besar, angka, dan simbol.
// Supabase menegakkan aturan ini di server; validasi di sini hanya agar pesan galat cepat dan jelas.
export const MIN_LOGIN_PASSWORD_LENGTH = 8;

// Daftar simbol yang dihitung Supabase.
const SYMBOLS = '!@#$%^&*()_+-=[]{};\'\\:"|<>?,./`~';

export interface PasswordChecks {
  length: boolean;
  lower: boolean;
  upper: boolean;
  digit: boolean;
  symbol: boolean;
}

export function checkLoginPassword(password: string): PasswordChecks {
  return {
    length: password.length >= MIN_LOGIN_PASSWORD_LENGTH,
    lower: /[a-z]/.test(password),
    upper: /[A-Z]/.test(password),
    digit: /[0-9]/.test(password),
    symbol: [...password].some((ch) => SYMBOLS.includes(ch)),
  };
}

export function isStrongLoginPassword(password: string): boolean {
  return Object.values(checkLoginPassword(password)).every(Boolean);
}
