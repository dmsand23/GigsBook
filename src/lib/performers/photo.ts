// src/lib/performers/photo.ts - pengambil foto performer dari URL luar (HANYA sisi server) dengan perlindungan SSRF.
// URL berasal dari spreadsheet, bukan dari browser, tapi tetap diperlakukan tidak tepercaya: hanya https, host tidak boleh
// menunjuk ke alamat privat/loopback/link-local (dicek setelah DNS, juga di setiap redirect), hanya tipe gambar raster,
// ukuran dibatasi, ada timeout. SVG ditolak (bisa membawa skrip).
// Catatan: pengecekan DNS dan fetch adalah dua langkah terpisah (celah DNS-rebinding kecil, upaya terbaik).
import { lookup } from 'node:dns/promises';
import net from 'node:net';

const TIMEOUT_MS = 6000;
export const MAX_PHOTO_BYTES = 1_500_000;
const MAX_REDIRECTS = 4;
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);

export function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0)
    );
  }
  if (net.isIPv6(ip)) {
    const v = ip.toLowerCase();
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v);
    if (mapped) return isPrivateIp(mapped[1]);
    return v === '::' || v === '::1' || /^f[cd]/.test(v) || /^fe[89ab]/.test(v) || v.startsWith('ff');
  }
  return true; // bukan IP valid = tolak
}

/** Validasi bentuk URL: https, port default, tanpa kredensial, bukan IP literal/localhost. */
export function parsePhotoUrl(raw: string): URL | null {
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) return null;
  const host = u.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return null;
  if (net.isIP(host.replace(/^\[|\]$/g, ''))) return null;
  return u;
}

async function assertPublicHost(host: string): Promise<boolean> {
  try {
    const addrs = await lookup(host, { all: true });
    return addrs.length > 0 && addrs.every((a) => !isPrivateIp(a.address));
  } catch {
    return false;
  }
}

/** Ambil gambar; null bila tidak valid/aman/ditemukan. Tidak melempar error. */
export async function fetchPhoto(rawUrl: string): Promise<{ type: string; bytes: ArrayBuffer } | null> {
  let current = parsePhotoUrl(rawUrl);
  for (let hop = 0; current && hop <= MAX_REDIRECTS; hop++) {
    if (!(await assertPublicHost(current.hostname))) return null;
    let res: Response;
    try {
      res = await fetch(current, {
        redirect: 'manual',
        cache: 'no-store',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { 'User-Agent': 'GigsBook/1.0 (performer photo proxy)', Accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif' },
      });
    } catch {
      return null;
    }
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) return null;
      try { current = parsePhotoUrl(new URL(loc, current).toString()); } catch { return null; }
      continue;
    }
    if (!res.ok || !res.body) return null;
    const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    if (!ALLOWED_TYPES.has(type)) return null;
    if (Number(res.headers.get('content-length') ?? 0) > MAX_PHOTO_BYTES) return null;
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_PHOTO_BYTES) { await reader.cancel(); return null; }
        chunks.push(value);
      }
    } catch {
      return null;
    }
    const out = new Uint8Array(total);
    let off = 0;
    for (const c of chunks) { out.set(c, off); off += c.byteLength; }
    return { type, bytes: out.buffer };
  }
  return null;
}
