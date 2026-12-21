// src/lib/data/events.ts
// Satu-satunya tempat yang membaca/menulis tabel events. Semua isi dienkripsi sebelum keluar dari browser.
import type { SupabaseClient } from '@supabase/supabase-js';
import { aad, decryptJson, encryptJson } from '@/lib/crypto/primitives';
import { syncPublicEvent } from '@/lib/data/public';
import { eventPayloadSchema, type EventPayload } from '@/lib/schemas/event';

export interface EventRecord {
  id: string;
  payload: EventPayload;
  createdAt: string;
  updatedAt: string;
}

export async function listEvents(supabase: SupabaseClient, dek: CryptoKey, userId: string) {
  const { data, error } = await supabase
    .from('events')
    .select('id, ciphertext, iv, created_at, updated_at')
    .order('created_at', { ascending: false })
    .limit(1000);
  if (error) throw error;

  const events: EventRecord[] = [];
  let failed = 0;
  await Promise.all(
    (data ?? []).map(async (row) => {
      try {
        const raw = await decryptJson(dek, { ciphertext: row.ciphertext, iv: row.iv }, aad.event(userId, row.id));
        events.push({
          id: row.id,
          payload: eventPayloadSchema.parse(raw),
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        });
      } catch {
        failed += 1; // jangan gagalkan semua event karena satu baris rusak
      }
    }),
  );
  events.sort((a, b) => b.payload.date.localeCompare(a.payload.date) || b.createdAt.localeCompare(a.createdAt));
  return { events, failed };
}

interface SaveInput {
  id?: string;
  /** true = baris baru dengan id yang sudah ditentukan. */
  create?: boolean;
  payload: unknown;
}

/** Validasi -> enkripsi -> simpan. Mengembalikan id event. */
export async function saveEvent(supabase: SupabaseClient, dek: CryptoKey, userId: string, input: SaveInput) {
  const payload = eventPayloadSchema.parse(input.payload);
  const id = input.id ?? crypto.randomUUID();
  const enc = await encryptJson(dek, payload, aad.event(userId, id));
  if (input.id && !input.create) {
    const { error } = await supabase.from('events').update({ ciphertext: enc.ciphertext, iv: enc.iv }).eq('id', id);
    if (error) throw error;
    // Jaga salinan publik (bila event ini dibagikan) tetap sama dengan isi terbaru. Gagal di sini tidak
    // menggagalkan penyimpanan event; salinan lama tetap hanya berisi data non-biaya.
    await syncPublicEvent(supabase, id, payload).catch(() => {});
  } else {
    const { error } = await supabase.from('events').insert({
      id,
      user_id: userId,
      ciphertext: enc.ciphertext,
      iv: enc.iv,
    });
    if (error) throw error;
  }
  return id;
}

export async function deleteEvent(supabase: SupabaseClient, id: string) {
  const { error } = await supabase.from('events').delete().eq('id', id);
  if (error) throw error;
}
