'use client';
// src/components/settings/language-section.tsx - switch toggle bahasa Indonesia <-> English.
// Teksnya diedit di src/lib/i18n/locales/id.json dan src/lib/i18n/locales/en.json.
import { Card } from '@/components/ui';
import { useLanguage } from '@/lib/i18n';

export function LanguageSection() {
  const { t, language, setLanguage } = useLanguage();
  const english = language === 'en';

  const toggle = () => setLanguage(english ? 'id' : 'en');

  return (
    <Card className="flex flex-col gap-4">
      <div>
        <h2 className="text-lg font-bold">{t.language.title}</h2>
        <p className="mt-1 text-sm text-muted">{t.language.description}</p>
      </div>

      <div className="flex items-center gap-3">
        <span className={`text-[15px] ${english ? 'text-muted' : 'font-bold text-accent-fg'}`}>
          {t.language.indonesian}
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={english}
          aria-label={t.language.switchLabel}
          onClick={toggle}
          className={`relative h-8 w-14 shrink-0 rounded-full border transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
            english ? 'border-accent bg-accent' : 'border-border bg-accent-soft'
          }`}
        >
          <span
            aria-hidden
            className={`absolute top-1/2 h-6 w-6 -translate-y-1/2 rounded-full bg-white shadow transition-all ${
              english ? 'left-[calc(100%-1.75rem)]' : 'left-1'
            }`}
          />
        </button>
        <span className={`text-[15px] ${english ? 'font-bold text-accent-fg' : 'text-muted'}`}>
          {t.language.english}
        </span>
      </div>

      <p className="text-xs text-muted">{t.language.note}</p>
    </Card>
  );
}
