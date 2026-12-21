// scripts/places-selftest.ts  ->  npx tsx scripts/places-selftest.ts
// Menguji PARSER dan logika pelonggaran kueri terhadap bentuk balasan resmi Google Places API (New) dan Photon.
// Ini BUKAN uji koneksi ke layanan: data di bawah hanyalah contoh bentuk balasan untuk memastikan parsing benar.
import assert from 'node:assert/strict';
import { extractCity, parseGoogleAutocomplete, parsePhoton, relaxedQueries } from '../src/lib/places/providers';

// Bentuk balasan places:autocomplete (New)
const google = {
  suggestions: [
    {
      placePrediction: {
        place: 'places/ABC', placeId: 'ABC',
        text: { text: 'Tuban Sport Center, Jalan Basuki Rahmat, Sidorejo, Kabupaten Tuban, Jawa Timur, Indonesia' },
        structuredFormat: {
          mainText: { text: 'Tuban Sport Center' },
          secondaryText: { text: 'Jalan Basuki Rahmat, Sidorejo, Kabupaten Tuban, Jawa Timur, Indonesia' },
        },
      },
    },
    { queryPrediction: { text: { text: 'tuban sport' } } }, // harus diabaikan
    { placePrediction: { placeId: 'ABC', text: { text: 'duplikat' } } }, // ID sama: dibuang
    { placePrediction: { placeId: 'XYZ', text: { text: 'GOR Rangga Jaya Anoraga, Kota Surabaya, Jawa Timur, Indonesia' } } }, // tanpa structuredFormat
  ],
};
const g = parseGoogleAutocomplete(google);
assert.equal(g.length, 2);
assert.equal(g[0].name, 'Tuban Sport Center');
assert.equal(g[0].address, 'Jalan Basuki Rahmat, Sidorejo, Kabupaten Tuban, Jawa Timur, Indonesia');
assert.equal(g[0].city, 'Tuban');
assert.equal(g[1].name, 'GOR Rangga Jaya Anoraga');
assert.equal(g[1].city, 'Surabaya');
assert.deepEqual(parseGoogleAutocomplete({}), []); // balasan kosong = tidak ada hasil, bukan error
assert.deepEqual(parseGoogleAutocomplete(null), []);

assert.equal(extractCity('Jl. X, Kec. Tanah Abang, Kota Jakarta Pusat, Daerah Khusus Ibukota Jakarta, Indonesia'), 'Jakarta Pusat');
assert.equal(extractCity('Jalan Y, Kuala Lumpur, Malaysia'), ''); // tidak menebak

// Bentuk balasan Photon (GeoJSON)
const photon = {
  features: [
    { properties: { osm_type: 'N', osm_id: 1, name: 'Tuban Sport', county: 'Tuban', state: 'Jawa Timur', country: 'Indonesia' } },
    { properties: { osm_type: 'W', osm_id: 2, street: 'Jalan Veteran', housenumber: '5', county: 'Tuban', country: 'Indonesia' } },
    { properties: { osm_type: 'N', osm_id: 3, city: 'Tanpa nama' } }, // tanpa nama: dibuang
    { properties: { osm_type: 'N', osm_id: 4, name: 'Tuban Sport', county: 'Tuban', state: 'Jawa Timur', country: 'Indonesia' } }, // duplikat
  ],
};
const p = parsePhoton(photon);
assert.equal(p.length, 2);
assert.equal(p[0].name, 'Tuban Sport');
assert.equal(p[0].city, 'Tuban');
assert.equal(p[1].name, 'Jalan Veteran 5');

// Indonesia: `city` di OSM bisa berisi kecamatan/desa; Kota harus dari county (kab/kota).
const idPhoton = parsePhoton({
  features: [
    { properties: { osm_type: 'W', osm_id: 10, name: 'Tuban Sports Center', city: 'Semanding', county: 'Tuban', state: 'Jawa Timur', country: 'Indonesia', countrycode: 'ID' } },
    { properties: { osm_type: 'W', osm_id: 11, name: 'GOR Utama Bojonegoro', locality: 'Ngumpak Dalem', district: 'Dander', city: 'Ngumpak Dalem', county: 'Kabupaten Bojonegoro', state: 'Jawa Timur', country: 'Indonesia', countrycode: 'ID' } },
    { properties: { osm_type: 'W', osm_id: 12, name: 'Tempat X', city: 'Dander', state: 'Jawa Timur', country: 'Indonesia', countrycode: 'ID' } }, // tanpa county: kosong
    { properties: { osm_type: 'W', osm_id: 13, name: 'GOR Y', city: 'Kota Surabaya', country: 'Indonesia', countrycode: 'ID' } },
    { properties: { osm_type: 'W', osm_id: 14, name: 'Hall Z', city: 'Kuala Lumpur', country: 'Malaysia', countrycode: 'MY' } },
  ],
});
assert.equal(idPhoton[0].city, 'Tuban');
assert.equal(idPhoton[1].city, 'Bojonegoro');
assert.equal(idPhoton[2].city, '');
assert.equal(idPhoton[3].city, 'Surabaya');
assert.equal(idPhoton[4].city, 'Kuala Lumpur');

assert.deepEqual(relaxedQueries('Tuban Sport Center'), ['Tuban Sport Center', 'Tuban Sport', 'Tuban']);
assert.deepEqual(relaxedQueries('  Tuban  '), ['Tuban']);
assert.deepEqual(relaxedQueries('ab'), []);

console.log('places-selftest: SEMUA LULUS');
