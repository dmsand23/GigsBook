// src/app/(app)/settings/profile/page.tsx
import { SettingsSubpage } from '@/components/settings/settings-back';
import { ProfileSection } from '@/components/settings/profile-section';

export default function SettingsProfilePage() {
  return (
    <SettingsSubpage>
      <ProfileSection />
    </SettingsSubpage>
  );
}
