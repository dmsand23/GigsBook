// src/app/(app)/settings/about/page.tsx
import { SettingsSubpage } from '@/components/settings/settings-back';
import { AboutSection } from '@/components/settings/about-section';

export default function SettingsAboutPage() {
  return (
    <SettingsSubpage>
      <AboutSection />
    </SettingsSubpage>
  );
}
