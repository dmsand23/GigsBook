'use client';
// src/components/performer-avatar.tsx - avatar performer: foto dari database performer (Google Sheets) bila ada,
// kalau tidak ada tampil inisial. Foto diambil lewat /api/performers/photo (butuh login) sebagai blob, lalu ditampilkan
// dari blob: URL (sudah diizinkan CSP img-src). Hasil (termasuk "tidak ada foto") disimpan di memori selama tab terbuka.
import { useEffect, useState } from 'react';
import { useSession } from '@/components/providers/session-provider';

const GRADIENTS = [
  'linear-gradient(135deg,#5b3fe0,#8b5cf6)',
  'linear-gradient(135deg,#2a5bd7,#0ea5c6)',
  'linear-gradient(135deg,#1b7f55,#10a37f)',
  'linear-gradient(135deg,#c2410c,#ea580c)',
  'linear-gradient(135deg,#be185d,#ec4899)',
  'linear-gradient(135deg,#7c3aed,#db2777)',
];

function hash(text: string) {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return h;
}
export function initials(name: string) {
  const words = name.replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  return (words.length === 1 ? words[0].slice(0, 2) : words[0][0] + words[1][0]).toUpperCase();
}

// ---- Pemuatan foto (cache modul + antrean agar tidak membanjiri server) ----
const cache = new Map<string, string | null>(); // kunci nama -> blob URL, atau null = tidak ada foto
const pending = new Map<string, Promise<string | null | undefined>>();
const MAX_PARALLEL = 4;
let active = 0;
const waiters: (() => void)[] = [];
const keyOf = (name: string) => name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('id-ID');

async function acquire() {
  if (active >= MAX_PARALLEL) await new Promise<void>((r) => waiters.push(r));
  active++;
}
function release() { active--; waiters.shift()?.(); }

/** undefined = gagal sementara (jangan di-cache), null = memang tidak ada foto. */
async function load(name: string, key: string, token: string): Promise<string | null | undefined> {
  await acquire();
  try {
    const res = await fetch(`/api/performers/photo?name=${encodeURIComponent(name)}`, { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 404) { cache.set(key, null); return null; }
    if (!res.ok) return undefined;
    const url = URL.createObjectURL(await res.blob());
    cache.set(key, url);
    return url;
  } catch {
    return undefined;
  } finally {
    release();
  }
}

/** URL foto (blob:) atau null. `enabled=false` = jangan minta (mis. sudah diketahui tidak punya foto). */
export function usePerformerPhoto(name: string, enabled = true, debounceMs = 0): string | null {
  const { supabase } = useSession();
  const key = keyOf(name);
  const [url, setUrl] = useState<string | null>(() => (key && cache.get(key)) || null);

  useEffect(() => {
    if (!enabled || key.length < 2) { setUrl(null); return; }
    if (cache.has(key)) { setUrl(cache.get(key) ?? null); return; }
    setUrl(null);
    let cancelled = false;
    const timer = setTimeout(async () => {
      let p = pending.get(key);
      if (!p) {
        const { data } = await supabase.auth.getSession();
        const token = data.session?.access_token;
        if (!token) return;
        p = load(name, key, token).finally(() => pending.delete(key));
        pending.set(key, p);
      }
      const result = await p;
      if (!cancelled && result) setUrl(result);
    }, debounceMs);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [key, name, enabled, debounceMs, supabase]);

  return url;
}

/** Hanya lapisan foto: menutupi induknya (induk harus `relative overflow-hidden` dan bulat). Kosong bila tidak ada foto. */
export function PerformerPhoto({ name, enabled = true, debounceMs = 0 }: { name: string; enabled?: boolean; debounceMs?: number }) {
  const url = usePerformerPhoto(name, enabled, debounceMs);
  if (!url) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover" />;
}

/** Lingkaran avatar mandiri: inisial + foto di atasnya bila ada. */
export function PerformerAvatar({ name, size = 36, enabled = true, debounceMs = 0 }: { name: string; size?: number; enabled?: boolean; debounceMs?: number }) {
  return (
    <span
      aria-hidden
      className="relative flex shrink-0 items-center justify-center overflow-hidden rounded-full font-extrabold tracking-tight text-white shadow-sm"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.36), background: GRADIENTS[hash(name.toLowerCase()) % GRADIENTS.length] }}
    >
      {initials(name || '?')}
      <PerformerPhoto name={name} enabled={enabled} debounceMs={debounceMs} />
    </span>
  );
}
