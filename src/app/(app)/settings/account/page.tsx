// src/app/(app)/settings/account/page.tsx - Email, password login, dan keamanan Vault dalam satu halaman.
import { SettingsSubpage } from '@/components/settings/settings-back';
import { EmailSection } from '@/components/settings/email-section';
import { PasswordSection } from '@/components/settings/password-section';
import { SecuritySection } from '@/components/settings/security-section';

export default function SettingsAccountPage() {
  return (
    <SettingsSubpage>
      <EmailSection />
      <PasswordSection />
      <SecuritySection />
    </SettingsSubpage>
  );
}
