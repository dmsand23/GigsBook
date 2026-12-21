// src/lib/supabase/client.ts
// Perlu: npm i @supabase/supabase-js @supabase/ssr
// Hanya memakai kunci publik. Service role key TIDAK dipakai di aplikasi ini.
import { createBrowserClient } from '@supabase/ssr';

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  );
}
