// scripts/password-selftest.ts - uji aturan password login. Jalankan: npm run test:password
import { MIN_LOGIN_PASSWORD_LENGTH, checkLoginPassword, isStrongLoginPassword } from '../src/lib/password-policy';

const cases: [string, boolean, string][] = [
  ['Abcdef1!', true, 'tepat 8 karakter, semua jenis'],
  ['Abcde1!', false, '7 karakter'],
  ['abcdef1!', false, 'tanpa huruf besar'],
  ['ABCDEF1!', false, 'tanpa huruf kecil'],
  ['Abcdefg!', false, 'tanpa angka'],
  ['Abcdefg1', false, 'tanpa simbol'],
  ['Abcdef1 ', false, 'spasi bukan simbol'],
  ['Abcdef1£', false, 'simbol di luar daftar Supabase'],
  ['Pass_word-9', true, 'garis bawah dan strip dihitung simbol'],
  ['Sup3r`Kuat~', true, 'backtick dan tilde dihitung simbol'],
  ["Abc'def1", true, 'kutip tunggal dihitung simbol'],
  ['Abc\\def1', true, 'backslash dihitung simbol'],
  ['Abc"def1', true, 'kutip ganda dihitung simbol'],
  ['', false, 'kosong'],
];

let failed = 0;
for (const [password, expected, label] of cases) {
  const actual = isStrongLoginPassword(password);
  if (actual !== expected) {
    failed++;
    console.error(`GAGAL: ${label} (${JSON.stringify(password)}) -> ${actual}, seharusnya ${expected}`);
  }
}
if (MIN_LOGIN_PASSWORD_LENGTH !== 8) { failed++; console.error('GAGAL: panjang minimal harus 8'); }
const c = checkLoginPassword('abc');
if (c.length || !c.lower || c.upper || c.digit || c.symbol) { failed++; console.error('GAGAL: rincian checkLoginPassword'); }

if (failed) { console.error(`password-selftest GAGAL (${failed})`); process.exit(1); }
console.log(`password-selftest OK: ${cases.length} kasus`);
