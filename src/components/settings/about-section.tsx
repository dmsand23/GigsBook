'use client';
// src/components/settings/about-section.tsx - logo, nama, tagline, dan developer GigsBook.
import { BrandMark } from '@/components/brand';
import { Card } from '@/components/ui';
import { useLanguage } from '@/lib/i18n';

const GITHUB_USER = 'dmsand23';

export function AboutSection() {
  const { t } = useLanguage();
  return (
    <Card className="flex flex-col gap-6">
      <h2 className="sr-only">{t.about.title}</h2>
      <div className="flex flex-col items-center gap-3 text-center">
        <BrandMark size={96} priority />
        <div>
          <p className="text-2xl font-extrabold tracking-tight">GigsBook</p>
          <p className="text-muted">{t.about.tagline}</p>
        </div>
      </div>
      <dl className="flex items-center justify-between gap-3 border-t border-border pt-4 text-[15px]">
        <dt className="text-muted">{t.about.developerLabel}</dt>
        <dd>
          <a
            href={`https://github.com/${GITHUB_USER}`}
            target="_blank"
            rel="noopener noreferrer"
            className="font-bold text-accent-fg underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {GITHUB_USER}
          </a>
        </dd>
      </dl>
    </Card>
  );
}
