// src/app/(app)/settings/public-profile/page.tsx
import { SettingsSubpage } from '@/components/settings/settings-back';
import { PublicProfileSection } from '@/components/settings/public-profile-section';

export default function SettingsPublicProfilePage() {
  return (
    <SettingsSubpage>
      <PublicProfileSection />
    </SettingsSubpage>
  );
}
