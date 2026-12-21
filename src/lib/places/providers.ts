// src/lib/places/providers.ts - pencarian lokasi sisi-server (dipanggil oleh /api/places).
// Prioritas: Google Places API (New) "Autocomplete" bila GOOGLE_MAPS_API_KEY diisi (cakupan tempat usaha/venue
// di Indonesia jauh lebih lengkap); bila tidak, Photon (data OpenStreetMap, tanpa API key) sebagai cadangan nyata.
// Tidak ada daftar lokasi statis/palsu di sini: semua hasil berasal dari layanan tersebut.
// Berkas ini sengaja tidak mengimpor apa pun dari Next/React agar bisa diuji dengan `tsx`.
import { DICTIONARIES, fill, type Language } from '@/lib/i18n/dictionaries';

export interface PlaceSuggestion {
  /** ID stabil dari penyedia (untuk key React & dedupe). */
  id: string;
  /** Nama tempat, mis. "Tuban Sport Center". */
  name: string;
  /** Alamat/detail lokasi bila tersedia. */
  address: string;
  /** Kota/kabupaten bila bisa diturunkan; kosong jika tidak yakin (jangan menebak). */
  city: string;
}
export type ProviderName = 'google' | 'photon';
export interface SearchResult { provider: ProviderName; results: PlaceSuggestion[] }

export class ProviderError extends Error {
  constructor(message: string, public provider: ProviderName, public status?: number) {
    super(message);
    this.name = 'ProviderError';
  }
}

const TIMEOUT_MS = 6000;

async function fetchJson(url: string, init: RequestInit, provider: ProviderName, language: Language = 'id'): Promise<unknown> {
  const e = DICTIONARIES[language].errors;
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS), cache: 'no-store' });
  } catch (err) {
    throw new ProviderError(fill(e.placesUnreachable, { name: (err as Error).name }), provider);
  }
  if (!res.ok) throw new ProviderError(fill(e.placesBadStatus, { status: res.status }), provider, res.status);
  try {
    return await res.json();
  } catch {
    throw new ProviderError(e.placesInvalidReply, provider, res.status);
  }
}

// ---------- Utilitas ----------

const clip = (s: string, n: number) => s.trim().slice(0, n);

/** Turunkan nama kota/kabupaten dari alamat Indonesia ("..., Kabupaten Tuban, Jawa Timur, Indonesia" -> "Tuban"). */
export function extractCity(address: string): string {
  const parts = address.split(',').map((p) => p.trim()).filter(Boolean);
  for (const part of parts) {
    const m = /^(?:Kota\s+Administrasi|Kota|Kabupaten|Kab\.)\s+(.+)$/i.exec(part);
    if (m) return clip(m[1], 80);
  }
  return '';
}

// ---------- Google Places API (New) - Autocomplete ----------

interface GoogleText { text?: string }
interface GooglePrediction {
  placeId?: string;
  text?: GoogleText;
  structuredFormat?: { mainText?: GoogleText; secondaryText?: GoogleText };
}
export function parseGoogleAutocomplete(json: unknown): PlaceSuggestion[] {
  const suggestions = (json as { suggestions?: { placePrediction?: GooglePrediction }[] } | null)?.suggestions;
  if (!Array.isArray(suggestions)) return [];
  const seen = new Set<string>();
  const out: PlaceSuggestion[] = [];
  for (const s of suggestions) {
    const p = s?.placePrediction;
    if (!p) continue; // "queryPrediction" tidak dipakai
    const fullText = p.text?.text ?? '';
    const name = (p.structuredFormat?.mainText?.text ?? fullText.split(',')[0] ?? '').trim();
    if (!name) continue;
    const address = (p.structuredFormat?.secondaryText?.text ?? fullText.split(',').slice(1).join(',')).trim();
    const id = p.placeId ?? `${name}|${address}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name: clip(name, 120), address: clip(address, 250), city: extractCity(address) });
  }
  return out;
}

// Kotak pembatas Indonesia: condong (bias), BUKAN pembatasan, sehingga lokasi di luar negeri tetap bisa ditemukan.
const ID_BIAS = { rectangle: { low: { latitude: -11.5, longitude: 94.5 }, high: { latitude: 6.5, longitude: 141.5 } } };

export async function searchGoogle(query: string, apiKey: string, language: Language = 'id'): Promise<PlaceSuggestion[]> {
  const json = await fetchJson(
    'https://places.googleapis.com/v1/places:autocomplete',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': apiKey },
      // Tanpa sessionToken: tiap permintaan ditagih sebagai SKU "Autocomplete Requests" (kuota gratis bulanan Essentials).
      body: JSON.stringify({ input: query, languageCode: language, regionCode: 'ID', locationBias: ID_BIAS }),
    },
    'google',
    language,
  );
  return parseGoogleAutocomplete(json).slice(0, 8);
}

// ---------- Photon (OpenStreetMap), cadangan tanpa API key ----------

interface PhotonFeature { properties?: Record<string, string | undefined>; geometry?: { coordinates?: number[] } }

const ID_ADMIN_PREFIX = /^(?:Kota\s+Administrasi|Kota|Kabupaten|Kab\.)\s+/i;

/**
 * Kota/kabupaten dari properti Photon. Untuk Indonesia, `city` di OSM sering berisi kecamatan atau desa
 * (mis. "Semanding", "Ngumpak Dalem"), jadi HANYA `county` (tingkat kabupaten/kota) yang dipakai.
 * Bila `county` tidak ada, kosongkan (jangan menebak). Di luar Indonesia, pakai city lalu county.
 */
export function photonCity(p: Record<string, string | undefined>): string {
  const isId = p.countrycode?.toUpperCase() === 'ID' || /^indonesia$/i.test(p.country ?? '');
  if (!isId) return clip(p.city ?? p.county ?? '', 80);
  if (p.county) return clip(p.county.replace(ID_ADMIN_PREFIX, ''), 80);
  // Tanpa county: hanya terima city yang jelas-jelas berawalan "Kota"/"Kabupaten".
  if (p.city && ID_ADMIN_PREFIX.test(p.city)) return clip(p.city.replace(ID_ADMIN_PREFIX, ''), 80);
  return '';
}

export function parsePhoton(json: unknown): PlaceSuggestion[] {
  const features = (json as { features?: PhotonFeature[] } | null)?.features;
  if (!Array.isArray(features)) return [];
  const seen = new Set<string>();
  const out: PlaceSuggestion[] = [];
  for (const f of features) {
    const p = f.properties ?? {};
    const name = (p.name ?? [p.street, p.housenumber].filter(Boolean).join(' ')).trim();
    if (!name) continue;
    const city = photonCity(p);
    const street = [p.street, p.housenumber].filter(Boolean).join(' ');
    // Alamat memuat semua tingkat (desa, kecamatan, kab/kota, provinsi) agar pengguna bisa memeriksanya sendiri.
    const address = [...new Set([p.name !== street ? street : '', p.locality, p.district, p.city, p.county, p.state, p.country].filter((x): x is string => !!x))].join(', ');
    const id = `${p.osm_type ?? ''}${p.osm_id ?? ''}` || `${name}|${address}`;
    const key = `${name}|${address}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id: id + '|' + out.length, name: clip(name, 120), address: clip(address, 250), city: clip(city, 80) });
  }
  return out;
}

/** Photon mencocokkan setiap kata; jika kueri penuh nihil, longgarkan dengan membuang kata terakhir (mis. "Tuban Sport Center" -> "Tuban Sport"). */
export function relaxedQueries(query: string): string[] {
  const words = query.trim().split(/\s+/).filter(Boolean);
  const out = [words.join(' ')];
  for (let n = words.length - 1; n >= Math.max(1, words.length - 2); n--) out.push(words.slice(0, n).join(' '));
  return [...new Set(out)].filter((q) => q.length >= 3);
}

export async function searchPhoton(query: string, language: Language = 'id'): Promise<PlaceSuggestion[]> {
  const merged: PlaceSuggestion[] = [];
  const seen = new Set<string>();
  let lastError: ProviderError | null = null;
  let succeeded = false;
  for (const q of relaxedQueries(query)) {
    try {
      const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=8&lat=-2.5&lon=118&zoom=4`;
      const json = await fetchJson(url, { headers: { 'User-Agent': 'GigsBook/1.0 (place autocomplete)', Accept: 'application/json' } }, 'photon', language);
      succeeded = true;
      for (const r of parsePhoton(json)) {
        const k = `${r.name}|${r.address}`;
        if (!seen.has(k)) { seen.add(k); merged.push(r); }
      }
      if (merged.length >= 3) break; // cukup relevan: tidak perlu melonggarkan lagi
    } catch (err) {
      lastError = err as ProviderError;
      if (!succeeded) break; // layanan tidak bisa dihubungi sama sekali
    }
  }
  if (!succeeded && lastError) throw lastError;
  return merged.slice(0, 8);
}

// ---------- Titik masuk ----------

export async function searchPlaces(
  query: string, env: { GOOGLE_MAPS_API_KEY?: string }, language: Language = 'id',
): Promise<SearchResult> {
  const key = env.GOOGLE_MAPS_API_KEY?.trim();
  if (key) return { provider: 'google', results: await searchGoogle(query, key, language) };
  return { provider: 'photon', results: await searchPhoton(query, language) };
}
