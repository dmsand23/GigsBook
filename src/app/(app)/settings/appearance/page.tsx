// src/app/(app)/settings/appearance/page.tsx - tampilan + kategori event.
import { SettingsSubpage } from '@/components/settings/settings-back';
import { AppearanceSection } from '@/components/settings/appearance-section';
import { CategoriesSection } from '@/components/settings/categories-section';

export default function SettingsAppearancePage() {
  return (
    <SettingsSubpage>
      <AppearanceSection />
      <CategoriesSection />
    </SettingsSubpage>
  );
}
