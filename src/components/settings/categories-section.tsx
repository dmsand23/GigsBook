'use client';
// src/components/settings/categories-section.tsx - kelola kategori event buatan sendiri (disimpan terenkripsi).
import { useMemo, useState, type FormEvent } from 'react';
import { Trash2 } from 'lucide-react';
import { Button, Card, Input } from '@/components/ui';
import { useEvents } from '@/components/providers/events-provider';
import { useSession } from '@/components/providers/session-provider';
import { useToast } from '@/components/toast';
import { DEFAULT_CATEGORIES, categoryLabel } from '@/lib/schemas/event';
import { fill, useLanguage } from '@/lib/i18n';

export function CategoriesSection() {
  const { meta, saveMeta } = useSession();
  const { events } = useEvents();
  const { t, language } = useLanguage();
  const { toast } = useToast();
  const [name, setName] = useState('');
  const usage = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of events) map.set(e.payload.category, (map.get(e.payload.category) ?? 0) + 1);
    return map;
  }, [events]);

  async function add(e: FormEvent) {
    e.preventDefault();
    const value = name.trim();
    if (!value) return;
    const all = [...DEFAULT_CATEGORIES, ...meta.customCategories];
    if (all.some((c) => c.toLowerCase() === value.toLowerCase())) return toast(t.settingsCategories.alreadyExists, 'error');
    try {
      await saveMeta({ customCategories: [...meta.customCategories, value] });
      setName('');
    } catch {
      toast(t.settingsCategories.saveError, 'error');
    }
  }

  async function remove(category: string) {
    try {
      await saveMeta({ customCategories: meta.customCategories.filter((c) => c !== category) });
    } catch {
      toast(t.settingsCategories.deleteError, 'error');
    }
  }

  return (
    <Card className="flex flex-col gap-4">
      <h2 className="text-lg font-bold">{t.settingsCategories.title}</h2>
      <p className="flex flex-wrap gap-2 text-sm">
        {DEFAULT_CATEGORIES.map((c) => <span key={c} className="rounded-full border border-border px-3 py-1 text-muted">{categoryLabel(c, language)}</span>)}
      </p>
      {meta.customCategories.length > 0 && (
        <ul className="flex flex-col gap-2">
          {meta.customCategories.map((c) => {
            const used = usage.get(c) ?? 0;
            return (
              <li key={c} className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2">
                <span className="font-medium">{c} <span className="text-sm font-normal text-muted">{fill(t.settingsCategories.usedBy, { count: used })}</span></span>
                <button type="button" disabled={used > 0} onClick={() => void remove(c)} aria-label={fill(t.settingsCategories.deleteCategory, { name: c })} title={used > 0 ? t.settingsCategories.stillInUse : t.common.delete} className="flex h-10 w-10 items-center justify-center rounded-lg text-muted hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40">
                  <Trash2 size={16} aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <form onSubmit={add} className="flex gap-2">
        <Input aria-label={t.settingsCategories.newCategoryLabel} maxLength={40} placeholder={t.settingsCategories.newCategoryPlaceholder} value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="submit" variant="secondary">{t.common.add}</Button>
      </form>
      <p className="text-xs text-muted">{t.settingsCategories.note}</p>
    </Card>
  );
}
