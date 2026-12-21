// src/app/(app)/settings/language/page.tsx
import { SettingsSubpage } from '@/components/settings/settings-back';
import { LanguageSection } from '@/components/settings/language-section';

export default function SettingsLanguagePage() {
  return (
    <SettingsSubpage>
      <LanguageSection />
    </SettingsSubpage>
  );
}
