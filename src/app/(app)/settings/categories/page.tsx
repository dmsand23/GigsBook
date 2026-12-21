// src/app/(app)/settings/categories/page.tsx - halaman ini sudah digabung; arahkan ke /settings/appearance.
import { redirect } from 'next/navigation';

export default function SettingsLegacyRedirect() {
  redirect('/settings/appearance');
}
