'use client';
// src/lib/use-cooldown.ts - hitung mundur yang tahan pindah halaman/refresh (waktu berakhir disimpan di localStorage).
import { useCallback, useEffect, useRef, useState } from 'react';

function readUntil(key: string): number {
  try {
    const value = Number(localStorage.getItem(key));
    return Number.isFinite(value) ? value : 0;
  } catch {
    return 0; // penyimpanan lokal tidak tersedia: pakai hitungan di memori saja
  }
}

export function useCooldown(storageKey: string) {
  const [remaining, setRemaining] = useState(0);
  const untilRef = useRef(0);

  useEffect(() => {
    const tick = () => {
      const until = Math.max(untilRef.current, readUntil(storageKey));
      setRemaining(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
    };
    untilRef.current = 0;
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [storageKey]);

  /** Mulai hitung mundur `seconds` detik dari sekarang. */
  const start = useCallback((seconds: number) => {
    const until = Date.now() + seconds * 1000;
    untilRef.current = until;
    try {
      localStorage.setItem(storageKey, String(until));
    } catch {
      /* abaikan */
    }
    setRemaining(seconds);
  }, [storageKey]);

  return { remaining, start };
}
