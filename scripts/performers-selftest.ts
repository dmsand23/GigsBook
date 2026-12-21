// scripts/performers-selftest.ts  ->  npx tsx scripts/performers-selftest.ts
// Menguji PARSER, dedupe, dan pencarian terhadap bentuk data spreadsheet DATABASE_PERFORMER.
// Ini BUKAN uji koneksi ke Google: data di bawah hanyalah contoh bentuk baris (judul + data) untuk memastikan logika benar.
import assert from 'node:assert/strict';
import { cleanPhotoUrl, dedupePerformers, findPerformer, parseTab, searchPerformers } from '../src/lib/performers/sheet';
import { isPrivateIp, parsePhotoUrl } from '../src/lib/performers/photo';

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

// Foto: hanya https; kolom dikenali dari judul "Link foto"; tab tanpa kolom foto = kosong
const withPhoto = parseTab([
  ['Band Indonesia', 'Data Alias', 'Link foto'],
  ['Dewa 19', 'Dewa', 'https://upload.wikimedia.org/wikipedia/commons/a/a1/Dewa19.jpg'],
  ['Naif', '', 'http://insecure.example/naif.jpg'],
  ['Gigi', '', 'javascript:alert(1)'],
  ['Slank', '', ''],
]);
assert.equal(withPhoto[0].photo, 'https://upload.wikimedia.org/wikipedia/commons/a/a1/Dewa19.jpg');
assert.deepEqual(withPhoto.slice(1).map((e) => e.photo), ['', '', '']);
assert.equal(bands[0].photo, '');
assert.equal(cleanPhotoUrl('https://user:pw@x.com/a.jpg'), '');
assert.equal(findPerformer(dedupePerformers([withPhoto]), 'dewa  19')?.photo.startsWith('https://'), true);
assert.equal(findPerformer(all, 'tidak ada'), undefined);
// Dedupe: foto dari tab lain dipakai bila tab pertama kosong
assert.equal(dedupePerformers([[{ name: 'X', alias: '', photo: '' }], [{ name: 'x', alias: '', photo: 'https://a.example/x.png' }]])[0].photo, 'https://a.example/x.png');

// SSRF: alamat privat/loopback/metadata ditolak, URL tidak aman ditolak
for (const ip of ['127.0.0.1', '10.0.0.5', '192.168.1.1', '172.16.0.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', 'bukan-ip']) assert.equal(isPrivateIp(ip), true, ip);
for (const ip of ['8.8.8.8', '151.101.1.1', '2606:4700:4700::1111']) assert.equal(isPrivateIp(ip), false, ip);
for (const u of ['http://a.com/x.jpg', 'https://localhost/x.jpg', 'https://127.0.0.1/x.jpg', 'https://[::1]/x.jpg', 'https://a.com:8443/x.jpg', 'https://u:p@a.com/x.jpg', 'https://svc.internal/x.jpg', 'ftp://a.com/x', 'bukan url']) assert.equal(parsePhotoUrl(u), null, u);
assert.ok(parsePhotoUrl('https://i.scdn.co/image/abc123'));
console.log('performers-selftest OK');
