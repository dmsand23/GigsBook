// scripts/performers-selftest.ts  ->  npx tsx scripts/performers-selftest.ts
// Menguji PARSER, dedupe, dan pencarian terhadap bentuk data spreadsheet DATABASE_PERFORMER.
// Ini BUKAN uji koneksi ke Google: data di bawah hanyalah contoh bentuk baris (judul + data) untuk memastikan logika benar.
import assert from 'node:assert/strict';
import { dedupePerformers, parseTab, searchPerformers } from '../src/lib/performers/sheet';

// Tab seperti "DB Band Indonesia": Band Indonesia | Data Alias | Link foto
const bands = parseTab([
  ['Band Indonesia', 'Data Alias', 'Link foto'],
  ['510', 'SIO, sebelumnya Slap It Out', ''],
  ['Dewa 19', 'Dewa'],
  ['  Efek   Rumah Kaca ', 'ERK'],
  ['', 'baris tanpa nama dibuang'],
  ['Jenny', 'sekarang FSTVLST'],
  ['FSTVLST', 'Festivalist'],
  [],
]);
assert.equal(bands.length, 5);
assert.equal(bands[2].name, 'Efek Rumah Kaca'); // spasi dirapikan
assert.equal(bands[0].alias, 'SIO, sebelumnya Slap It Out');

// Tab lain dengan urutan kolom berbeda & tanpa kolom alias: kolom dikenali dari judul
const solo = parseTab([['Catatan', 'Solois Indonesia'], ['x', 'Tulus'], ['y', 'Dewa 19']]);
assert.deepEqual(solo.map((e) => e.name), ['Tulus', 'Dewa 19']);
assert.deepEqual(parseTab([]), []);
assert.deepEqual(parseTab([['Band Indonesia']]), []); // hanya judul

// Dedupe lintas tab: huruf besar/kecil & spasi diabaikan, alias digabung, hasil terurut
const all = dedupePerformers([bands, solo, parseTab([['Band', 'Alias'], ['dewa  19', 'Dewa Sembilan Belas']])]);
assert.equal(all.filter((e) => e.name.toLowerCase().includes('dewa')).length, 1);
const dewa = all.find((e) => e.name === 'Dewa 19')!;
assert.ok(dewa.alias.includes('Dewa') && dewa.alias.includes('Sembilan'));
assert.deepEqual(all.map((e) => e.name), [...all.map((e) => e.name)].sort((a, b) => a.localeCompare(b, 'id-ID')));

// Pencarian: awalan nama > alias; tanpa duplikat; tanpa hasil = daftar kosong (input manual tetap diizinkan di UI)
assert.equal(searchPerformers(all, 'efek')[0].name, 'Efek Rumah Kaca');
assert.equal(searchPerformers(all, 'ERK')[0].name, 'Efek Rumah Kaca'); // lewat alias
assert.equal(searchPerformers(all, 'rumah')[0].name, 'Efek Rumah Kaca'); // awalan kata
assert.equal(searchPerformers(all, 'slap')[0].name, '510'); // alias memuat "Slap It Out"
assert.deepEqual(searchPerformers(all, 'zzzz'), []);
assert.deepEqual(searchPerformers(all, '  '), []);
assert.ok(searchPerformers(all, 'e', 3).length <= 3);
console.log('performers-selftest OK');
