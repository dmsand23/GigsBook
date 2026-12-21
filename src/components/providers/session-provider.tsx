'use client';
// src/components/providers/session-provider.tsx
// Satu sumber kebenaran untuk: sesi login Supabase, status Vault (kunci enkripsi), dan pengaturan tampilan.
// Kunci enkripsi (DEK) non-extractable hidup di memori dan, setelah passphrase benar, disimpan di IndexedDB
// selama 1 jam (lihat lib/crypto/session-store.ts) sehingga refresh/menutup browser tidak meminta passphrase lagi.
// Setelah 1 jam, atau saat Kunci Vault / Keluar, rekaman dihapus dan passphrase diminta kembali.
import {
  createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode,
} from 'react';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';
import { aad, decryptJson, encryptJson, type EncryptedPayload } from '@/lib/crypto/primitives';
import {
  changePassphrase, createVault, regenerateRecoveryKey, resetPassphraseWithRecoveryKey, unlockWithPassphrase, type VaultCreated, type VaultRecord,
} from '@/lib/crypto/vault';
import {
  broadcastVaultLock, clearVaultSession, loadVaultSession, onVaultLockBroadcast, saveVaultSession,
} from '@/lib/crypto/session-store';
import { vaultMetaSchema, type VaultMeta } from '@/lib/schemas/event';
import {
  applySettings, DEFAULT_SETTINGS, parseSettings, readCachedSettings, type UserSettings,
} from '@/lib/settings';
import { currentT } from '@/lib/i18n/dictionaries';

export type SessionStatus = 'loading' | 'signed-out' | 'error' | 'needs-setup' | 'locked' | 'unlocked';

interface ProfileState {
  userId: string;
  state: 'none' | 'ready' | 'error';
  record: VaultRecord | null;
  displayName: string;
  metaCipher: EncryptedPayload | null;
}

interface SessionValue {
  supabase: SupabaseClient;
  status: SessionStatus;
  user: User | null;
  displayName: string;
  dek: CryptoKey | null;
  meta: VaultMeta;
  /** Waktu (ms epoch) Vault terkunci otomatis; null bila terkunci. */
  vaultExpiresAt: number | null;
  /** Alasan terakhir Vault terkunci tanpa tindakan pengguna (untuk pesan di halaman buka Vault). */
  lockReason: 'expired' | null;
  settings: UserSettings;
  /** Langkah 1 pendaftaran Vault: buat kunci di memori, kembalikan Recovery Key untuk ditampilkan. */
  beginSetup: (passphrase: string) => Promise<string>;
  /** Langkah 2: simpan material kunci terbungkus ke database, lalu buka Vault. */
  completeSetup: (displayName: string) => Promise<void>;
  unlock: (passphrase: string) => Promise<void>;
  recover: (recoveryKey: string, newPassphrase: string) => Promise<void>;
  saveMeta: (meta: VaultMeta) => Promise<void>;
  updateSettings: (patch: Partial<UserSettings>) => Promise<void>;
  saveDisplayName: (name: string) => Promise<void>;
  /** Ganti passphrase Vault (butuh passphrase lama). Data tidak perlu dienkripsi ulang. */
  changeVaultPassphrase: (current: string, next: string) => Promise<void>;
  /** Buat Recovery Key baru (yang lama mati). Mengembalikan kunci untuk ditampilkan SEKALI. */
  regenerateRecovery: (passphrase: string) => Promise<string>;
  lock: () => void;
  signOut: () => Promise<void>;
  retryProfile: () => void;
}

const SessionContext = createContext<SessionValue | null>(null);
const EMPTY_META: VaultMeta = { customCategories: [] };

async function readMeta(key: CryptoKey, userId: string, cipher: EncryptedPayload | null): Promise<VaultMeta> {
  if (!cipher) return EMPTY_META;
  try {
    return vaultMetaSchema.parse(await decryptJson(key, cipher, aad.meta(userId)));
  } catch {
    return EMPTY_META; // meta rusak tidak boleh mengunci seluruh akun
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const supabase = useMemo(() => createClient(), []);
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<ProfileState | null>(null);
  const [unlocked, setUnlocked] = useState<{ userId: string; key: CryptoKey; meta: VaultMeta; expiresAt: number } | null>(null);
  // Akun yang sesi Vault-nya sudah dicoba dipulihkan dari penyimpanan browser (mencegah kilatan halaman "terkunci").
  const [restoredFor, setRestoredFor] = useState<string | null>(null);
  const [lockReason, setLockReason] = useState<'expired' | null>(null);
  const [pending, setPending] = useState<(VaultCreated & { userId: string }) | null>(null);
  const [settings, setSettings] = useState<UserSettings>(() =>
    typeof window === 'undefined' ? DEFAULT_SETTINGS : (readCachedSettings() ?? DEFAULT_SETTINGS),
  );
  const [reloadKey, setReloadKey] = useState(0);
  const userId = user?.id ?? null;

  // --- Sesi login ---
  useEffect(() => {
    let active = true;
    supabase.auth.getUser().then(({ data }) => {
      if (!active) return;
      setUser(data.user ?? null);
      setAuthReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null); // hanya set state: jangan panggil Supabase di sini
      setAuthReady(true);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [supabase]);

  // --- Profil Vault (material kunci terbungkus) ---
  useEffect(() => {
    if (!userId) return;
    let active = true;
    supabase
      .from('profiles')
      .select('display_name, kdf_salt, kdf_iterations, wrapped_dek, wrapped_dek_recovery, meta_ciphertext, meta_iv')
      .eq('user_id', userId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) return setProfile({ userId, state: 'error', record: null, displayName: '', metaCipher: null });
        if (!data) return setProfile({ userId, state: 'none', record: null, displayName: '', metaCipher: null });
        setProfile({
          userId,
          state: 'ready',
          displayName: data.display_name ?? '',
          record: {
            kdf_salt: data.kdf_salt,
            kdf_iterations: data.kdf_iterations,
            wrapped_dek: data.wrapped_dek,
            wrapped_dek_recovery: data.wrapped_dek_recovery,
          },
          metaCipher:
            data.meta_ciphertext && data.meta_iv ? { ciphertext: data.meta_ciphertext, iv: data.meta_iv } : null,
        });
      });
    return () => {
      active = false;
    };
  }, [supabase, userId, reloadKey]);

  // --- Pengaturan tampilan ---
  useEffect(() => {
    if (!userId) return;
    let active = true;
    supabase
      .from('user_settings')
      .select('theme, accent, ui_size')
      .maybeSingle()
      .then(({ data }) => {
        if (active && data) setSettings(parseSettings(data));
      });
    return () => {
      active = false;
    };
  }, [supabase, userId]);

  useEffect(() => {
    applySettings(settings);
    if (settings.theme !== 'system') return;
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applySettings(settings);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [settings]);

  // --- Pulihkan sesi Vault (maks. 1 jam) setelah refresh / browser dibuka lagi ---
  useEffect(() => {
    if (!userId || profile?.userId !== userId || profile.state !== 'ready' || !profile.record) return;
    if (restoredFor === userId || (unlocked && unlocked.userId === userId)) return;
    let active = true;
    (async () => {
      try {
        const saved = await loadVaultSession(userId);
        if (!saved) return;
        // Pastikan kunci tersimpan benar-benar cocok dengan akun ini (bila ada meta terenkripsi, harus bisa didekripsi).
        if (profile.metaCipher) await decryptJson(saved.key, profile.metaCipher, aad.meta(userId));
        const meta = await readMeta(saved.key, userId, profile.metaCipher);
        if (active) setUnlocked({ userId, key: saved.key, meta, expiresAt: saved.expiresAt });
      } catch {
        await clearVaultSession(); // kunci tak cocok/rusak: buang, minta passphrase
      } finally {
        if (active) setRestoredFor(userId);
      }
    })();
    return () => { active = false; };
  }, [userId, profile, restoredFor, unlocked]);

  // Keluar (sesi login habis / signOut di tab lain): buang kunci tersimpan agar tidak menggantung.
  useEffect(() => {
    if (authReady && !userId) {
      setUnlocked(null);
      setRestoredFor(null);
      void clearVaultSession();
    }
  }, [authReady, userId]);

  // Kedaluwarsa benar-benar ditegakkan: timer + pemeriksaan ulang saat tab aktif lagi (timer bisa tertunda saat laptop tidur).
  const expiresAt = unlocked?.expiresAt ?? null;
  useEffect(() => {
    if (expiresAt === null) return;
    const expire = () => {
      void clearVaultSession();
      broadcastVaultLock();
      setLockReason('expired');
      setUnlocked(null);
    };
    const check = () => { if (Date.now() >= expiresAt) expire(); };
    const remaining = expiresAt - Date.now();
    if (remaining <= 0) { expire(); return; }
    const timer = setTimeout(expire, remaining);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, [expiresAt]);

  // Kunci di satu tab = kunci di semua tab.
  useEffect(() => onVaultLockBroadcast(() => setUnlocked(null)), []);

  // --- Turunan (tidak ada state ganda yang bisa basi saat berganti akun) ---
  const currentProfile = profile && profile.userId === userId ? profile : null;
  const unlockedNow = unlocked && unlocked.userId === userId ? unlocked : null;
  const pendingNow = pending && pending.userId === userId ? pending : null;

  let status: SessionStatus;
  if (!authReady) status = 'loading';
  else if (!userId) status = 'signed-out';
  else if (!currentProfile) status = 'loading';
  else if (currentProfile.state === 'error') status = 'error';
  else if (currentProfile.state === 'none') status = 'needs-setup';
  else if (!unlockedNow && restoredFor !== userId) status = 'loading'; // sedang memeriksa sesi Vault tersimpan
  else if (!unlockedNow) status = 'locked';
  else status = 'unlocked';

  const beginSetup = useCallback(
    async (passphrase: string) => {
      if (!userId) throw new Error(currentT().errors.notSignedIn);
      const created = await createVault(passphrase);
      setPending({ ...created, userId });
      return created.recoveryKey;
    },
    [userId],
  );

  const completeSetup = useCallback(
    async (displayName: string) => {
      if (!userId || !pendingNow) throw new Error(currentT().errors.setupSessionMissing);
      const name = displayName.trim().slice(0, 60);
      const { error } = await supabase
        .from('profiles')
        .insert({ user_id: userId, display_name: name || null, ...pendingNow.record });
      if (error) throw error;
      setProfile({ userId, state: 'ready', record: pendingNow.record, displayName: name, metaCipher: null });
      const expiresAt = await saveVaultSession(userId, pendingNow.dek);
      setLockReason(null);
      setRestoredFor(userId);
      setUnlocked({ userId, key: pendingNow.dek, meta: EMPTY_META, expiresAt });
      setPending(null);
    },
    [supabase, userId, pendingNow],
  );

  const unlock = useCallback(
    async (passphrase: string) => {
      if (!userId || !currentProfile?.record) throw new Error(currentT().errors.vaultProfileNotLoaded);
      const key = await unlockWithPassphrase(currentProfile.record, passphrase); // salah -> throw, tidak ada yang disimpan
      const meta = await readMeta(key, userId, currentProfile.metaCipher);
      const expiresAt = await saveVaultSession(userId, key);
      setLockReason(null);
      setUnlocked({ userId, key, meta, expiresAt });
    },
    [userId, currentProfile],
  );

  const recover = useCallback(
    async (recoveryKey: string, newPassphrase: string) => {
      if (!userId || !currentProfile?.record) throw new Error(currentT().errors.vaultProfileNotLoaded);
      const record = await resetPassphraseWithRecoveryKey(currentProfile.record, recoveryKey, newPassphrase);
      const { error } = await supabase
        .from('profiles')
        .update({ kdf_salt: record.kdf_salt, kdf_iterations: record.kdf_iterations, wrapped_dek: record.wrapped_dek })
        .eq('user_id', userId);
      if (error) throw error;
      const key = await unlockWithPassphrase(record, newPassphrase);
      const meta = await readMeta(key, userId, currentProfile.metaCipher);
      setProfile({ ...currentProfile, record });
      const expiresAt = await saveVaultSession(userId, key);
      setLockReason(null);
      setUnlocked({ userId, key, meta, expiresAt });
    },
    [supabase, userId, currentProfile],
  );

  const saveMeta = useCallback(
    async (next: VaultMeta) => {
      if (!userId || !unlockedNow) throw new Error(currentT().errors.vaultLocked);
      const meta = vaultMetaSchema.parse(next);
      const enc = await encryptJson(unlockedNow.key, meta, aad.meta(userId));
      const { error } = await supabase
        .from('profiles')
        .update({ meta_ciphertext: enc.ciphertext, meta_iv: enc.iv })
        .eq('user_id', userId);
      if (error) throw error;
      setUnlocked({ ...unlockedNow, meta });
    },
    [supabase, userId, unlockedNow],
  );

  const updateSettings = useCallback(
    async (patch: Partial<UserSettings>) => {
      const next = parseSettings({ ...settings, ...patch });
      setSettings(next);
      if (!userId) return;
      const { error } = await supabase.from('user_settings').upsert({ user_id: userId, ...next }, { onConflict: 'user_id' });
      if (error) throw error;
    },
    [supabase, userId, settings],
  );

  const saveDisplayName = useCallback(
    async (name: string) => {
      if (!userId || !currentProfile) throw new Error(currentT().errors.profileNotLoaded);
      const clean = name.trim().slice(0, 60);
      const { error } = await supabase.from('profiles').update({ display_name: clean || null }).eq('user_id', userId);
      if (error) throw error;
      setProfile({ ...currentProfile, displayName: clean });
    },
    [supabase, userId, currentProfile],
  );

  const changeVaultPassphrase = useCallback(
    async (current: string, next: string) => {
      if (!userId || !currentProfile?.record) throw new Error(currentT().errors.vaultProfileNotLoaded);
      const record = await changePassphrase(currentProfile.record, current, next);
      const { error } = await supabase
        .from('profiles')
        .update({ kdf_salt: record.kdf_salt, kdf_iterations: record.kdf_iterations, wrapped_dek: record.wrapped_dek })
        .eq('user_id', userId);
      if (error) throw error;
      setProfile({ ...currentProfile, record });
    },
    [supabase, userId, currentProfile],
  );

  const regenerateRecovery = useCallback(
    async (passphrase: string) => {
      if (!userId || !currentProfile?.record) throw new Error(currentT().errors.vaultProfileNotLoaded);
      const { record, recoveryKey } = await regenerateRecoveryKey(currentProfile.record, passphrase);
      const { error } = await supabase.from('profiles').update({ wrapped_dek_recovery: record.wrapped_dek_recovery }).eq('user_id', userId);
      if (error) throw error;
      setProfile({ ...currentProfile, record });
      return recoveryKey;
    },
    [supabase, userId, currentProfile],
  );

  const lock = useCallback(() => {
    void clearVaultSession(); // hapus sesi tersimpan: refresh sesudah ini meminta passphrase lagi
    broadcastVaultLock();
    setLockReason(null);
    setUnlocked(null);
  }, []);
  const signOut = useCallback(async () => {
    await clearVaultSession();
    broadcastVaultLock();
    setLockReason(null);
    setUnlocked(null);
    setPending(null);
    await supabase.auth.signOut();
  }, [supabase]);
  const retryProfile = useCallback(() => setReloadKey((k) => k + 1), []);

  const value = useMemo<SessionValue>(
    () => ({
      supabase, status, user,
      displayName: currentProfile?.displayName ?? '',
      dek: unlockedNow?.key ?? null,
      meta: unlockedNow?.meta ?? EMPTY_META,
      vaultExpiresAt: unlockedNow?.expiresAt ?? null,
      lockReason,
      settings, beginSetup, completeSetup, unlock, recover, saveMeta, saveDisplayName, changeVaultPassphrase,
      regenerateRecovery, updateSettings, lock, signOut, retryProfile,
    }),
    [supabase, status, user, currentProfile, unlockedNow, lockReason, settings, beginSetup, completeSetup, unlock, recover,
      saveMeta, saveDisplayName, changeVaultPassphrase, regenerateRecovery, updateSettings, lock, signOut, retryProfile],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession harus dipakai di dalam SessionProvider');
  return ctx;
}
