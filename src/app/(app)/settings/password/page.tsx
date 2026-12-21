// src/app/(app)/settings/password/page.tsx - halaman ini sudah digabung; arahkan ke /settings/account.
import { redirect } from 'next/navigation';

export default function SettingsLegacyRedirect() {
  redirect('/settings/account');
}
