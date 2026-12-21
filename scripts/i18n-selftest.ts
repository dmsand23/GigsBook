// scripts/i18n-selftest.ts - pastikan id.json dan en.json punya kunci + placeholder yang sepasang.
// Jalankan setelah mengedit src/lib/i18n/locales/*.json : npm run test:i18n
import en from '../src/lib/i18n/locales/en.json';
import id from '../src/lib/i18n/locales/id.json';

type Dict = Record<string, unknown>;

function flatten(dict: Dict, prefix = '', out = new Map<string, string>()): Map<string, string> {
  for (const [key, value] of Object.entries(dict)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') out.set(path, value);
    else if (value && typeof value === 'object') flatten(value as Dict, path, out);
    else throw new Error(`${path}: nilai harus teks atau grup teks`);
  }
  return out;
}

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
const idFlat = flatten(id as Dict);
const enFlat = flatten(en as Dict);
const problems: string[] = [];

for (const key of idFlat.keys()) if (!enFlat.has(key)) problems.push(`en.json kurang kunci: ${key}`);
for (const key of enFlat.keys()) if (!idFlat.has(key)) problems.push(`id.json kurang kunci: ${key}`);
for (const [key, text] of idFlat) {
  const other = enFlat.get(key);
  if (other !== undefined && placeholders(text) !== placeholders(other)) {
    problems.push(`placeholder beda di ${key}: id {${placeholders(text)}} vs en {${placeholders(other)}}`);
  }
  if (!text.trim()) problems.push(`id.json kosong: ${key}`);
  if (other !== undefined && !other.trim()) problems.push(`en.json kosong: ${key}`);
}

if (problems.length) {
  console.error(`i18n-selftest GAGAL (${problems.length} masalah):`);
  for (const p of problems) console.error(`- ${p}`);
  process.exit(1);
}
console.log(`i18n-selftest OK: ${idFlat.size} kunci sepasang di id.json dan en.json`);
