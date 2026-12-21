// src/lib/data/public.ts
// Profil publik + salinan publik event (TIDAK terenkripsi, tanpa biaya). Hanya terjadi atas pilihan pengguna.
import type { SupabaseClient } from '@supabase/supabase-js';
import { buildPublicSnapshot } from '@/lib/public-profile';
import type { EventPayload } from '@/lib/schemas/event';
import { currentT } from '@/lib/i18n/dictionaries';

export interface MyPublicProfile {
  username: string;
  displayName: string;
  bio: string;
  isPublic: boolean;
}

export class UsernameTakenError extends Error {
  constructor() {
    super(currentT().errors.usernameTaken);
    this.name = 'UsernameTakenError';
  }
}

export async function getMyPublicProfile(supabase: SupabaseClient, userId: string): Promise<MyPublicProfile | null> {
  const { data, error } = await supabase
    .from('public_profiles')
    .select('username, display_name, bio, is_public')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return { username: data.username, displayName: data.display_name ?? '', bio: data.bio ?? '', isPublic: data.is_public };
}

export async function isUsernameAvailable(supabase: SupabaseClient, username: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('username_available', { p_username: username });
  if (error) throw error;
  return data === true;
}

/** Buat (exists=false) atau ubah profil publik. Username bentrok -> UsernameTakenError. */
export async function saveMyPublicProfile(
  supabase: SupabaseClient, userId: string, input: MyPublicProfile, exists: boolean,
) {
  const row = {
    username: input.username,
    display_name: input.displayName.trim() || null,
    bio: input.bio.trim() || null,
    is_public: input.isPublic,
  };
  const { error } = exists
    ? await supabase.from('public_profiles').update(row).eq('user_id', userId)
    : await supabase.from('public_profiles').insert({ ...row, user_id: userId });
  if (error) {
    if (error.code === '23505') throw new UsernameTakenError();
    throw error;
  }
}

/** Hapus profil publik beserta semua event yang dibagikan. Event asli (terenkripsi) tidak tersentuh. */
export async function deleteMyPublicProfile(supabase: SupabaseClient, userId: string) {
  const a = await supabase.from('public_events').delete().eq('user_id', userId);
  if (a.error) throw a.error;
  const b = await supabase.from('public_profiles').delete().eq('user_id', userId);
  if (b.error) throw b.error;
}

export async function listSharedEventIds(supabase: SupabaseClient): Promise<Set<string>> {
  const { data, error } = await supabase.from('public_events').select('event_id').limit(1000);
  if (error) throw error;
  return new Set((data ?? []).map((r) => r.event_id as string));
}

/** Bagikan (share=true) atau berhenti membagikan satu event. Mengembalikan false bila event tidak boleh dibagikan. */
export async function setEventShared(
  supabase: SupabaseClient, userId: string, eventId: string, payload: EventPayload, share: boolean,
): Promise<boolean> {
  if (!share) {
    const { error } = await supabase.from('public_events').delete().eq('event_id', eventId);
    if (error) throw error;
    return true;
  }
  const snap = buildPublicSnapshot(payload);
  if (!snap) return false;
  const { error } = await supabase.from('public_events').upsert({ event_id: eventId, user_id: userId, ...snap }, { onConflict: 'event_id' });
  if (error) throw error;
  return true;
}

/** Bagikan semua event yang bisa dibagikan. Mengembalikan jumlah yang dibagikan. */
export async function shareAllEvents(
  supabase: SupabaseClient, userId: string, events: { id: string; payload: EventPayload }[],
): Promise<number> {
  const rows = events.flatMap((e) => {
    const snap = buildPublicSnapshot(e.payload);
    return snap ? [{ event_id: e.id, user_id: userId, ...snap }] : [];
  });
  for (let i = 0; i < rows.length; i += 100) {
    const { error } = await supabase.from('public_events').upsert(rows.slice(i, i + 100), { onConflict: 'event_id' });
    if (error) throw error;
  }
  return rows.length;
}

export async function unshareAllEvents(supabase: SupabaseClient, userId: string) {
  const { error } = await supabase.from('public_events').delete().eq('user_id', userId);
  if (error) throw error;
}

/**
 * Dipanggil setelah event DIEDIT: bila event ini sedang dibagikan, perbarui salinan publiknya (atau cabut bila
 * sudah tidak "hadir"). Tidak pernah membagikan event yang belum dibagikan. Baris yang tidak ada = tidak ada efek.
 */
export async function syncPublicEvent(supabase: SupabaseClient, eventId: string, payload: EventPayload) {
  const snap = buildPublicSnapshot(payload);
  const { error } = snap
    ? await supabase.from('public_events').update(snap).eq('event_id', eventId)
    : await supabase.from('public_events').delete().eq('event_id', eventId);
  if (error) throw error;
}
