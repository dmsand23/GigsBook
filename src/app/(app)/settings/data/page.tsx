// src/app/(app)/settings/data/page.tsx
import { SettingsSubpage } from '@/components/settings/settings-back';
import { DataSection } from '@/components/settings/data-section';

export default function SettingsDataPage() {
  return (
    <SettingsSubpage>
      <DataSection />
    </SettingsSubpage>
  );
}
