'use client';
// src/components/settings/appearance-section.tsx - tema, warna aksen, ukuran tampilan (disimpan per akun).
import { Card } from '@/components/ui';
import { useSession } from '@/components/providers/session-provider';
import { useToast } from '@/components/toast';
import type { AccentName, ThemePref, UiSize, UserSettings } from '@/lib/settings';
import { useLanguage } from '@/lib/i18n';

function Choice<T extends string>({ legend, name, value, options, onChange }: {
  legend: string; name: string; value: T; onChange: (v: T) => void;
  options: { value: T; label: string; swatch?: string }[];
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label key={o.value} className={`flex h-11 cursor-pointer items-center gap-2 rounded-xl border px-4 text-[15px] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent ${value === o.value ? 'border-accent bg-accent-soft font-bold text-accent-fg' : 'border-border'}`}>
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="sr-only" />
            {o.swatch && <span aria-hidden className="h-4 w-4 rounded-full" style={{ background: o.swatch }} />}
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function AppearanceSection() {
  const { settings, updateSettings } = useSession();
  const { t } = useLanguage();
  const { toast } = useToast();
  const change = (patch: Partial<UserSettings>) => updateSettings(patch).catch(() => toast(t.settings.saveError, 'error'));

  return (
    <Card className="flex flex-col gap-5">
      <h2 className="text-lg font-bold">{t.appearance.title}</h2>
      <Choice<ThemePref> legend={t.appearance.theme} name="theme" value={settings.theme} onChange={(v) => void change({ theme: v })}
        options={[{ value: 'light', label: t.appearance.themeLight }, { value: 'dark', label: t.appearance.themeDark }, { value: 'system', label: t.appearance.themeSystem }]} />
      <Choice<AccentName> legend={t.appearance.accent} name="accent" value={settings.accent} onChange={(v) => void change({ accent: v })}
        options={[
          { value: 'violet', label: t.appearance.accentViolet, swatch: '#5b3fe0' }, { value: 'blue', label: t.appearance.accentBlue, swatch: '#2a5bd7' },
          { value: 'green', label: t.appearance.accentGreen, swatch: '#1b7f55' }, { value: 'orange', label: t.appearance.accentOrange, swatch: '#b9510f' },
          { value: 'pink', label: t.appearance.accentPink, swatch: '#b83a73' },
        ]} />
      <Choice<UiSize> legend={t.appearance.uiSize} name="size" value={settings.ui_size} onChange={(v) => void change({ ui_size: v })}
        options={[{ value: 'small', label: t.appearance.uiSizeSmall }, { value: 'normal', label: t.appearance.uiSizeNormal }, { value: 'large', label: t.appearance.uiSizeLarge }]} />
      <p className="text-xs text-muted">{t.settings.savedToAccount}</p>
    </Card>
  );
}
