'use client';
// src/components/brand.tsx - logo GigsBook (public/logo.png) + nama aplikasi.
// logo.png berukuran 1920x1920 dengan margin transparan lebar (ikon hanya ~57% bidang). Agar ikon terlihat
// proporsional dan tajam di header, berkas ASLI dipakai apa adanya lalu "dipotong" lewat CSS (overflow-hidden
// + skala), bukan diganti gambar lain. next/image menyajikan versi berukuran kecil sehingga ringan.
import Image from 'next/image';
import Link from 'next/link';
import { useLanguage } from '@/lib/i18n';

const ICON_SCALE = 1.75; // 1 / 0.57: ikon mengisi kotak, margin transparan terpotong

export function BrandMark({ size = 40, priority = false }: { size?: number; priority?: boolean }) {
  const inner = Math.round(size * ICON_SCALE);
  return (
    <span className="relative inline-block shrink-0 overflow-hidden" style={{ width: size, height: size }} aria-hidden>
      <Image
        src="/logo.png"
        alt=""
        width={256}
        height={256}
        sizes={`${inner}px`}
        priority={priority}
        className="absolute left-1/2 top-1/2 max-w-none -translate-x-1/2 -translate-y-1/2 select-none"
        style={{ width: inner, height: inner }}
        draggable={false}
      />
    </span>
  );
}

export function Brand({
  size = 40, href = '/dashboard', className = '', textClassName = 'text-xl', priority = false,
}: { size?: number; href?: string | null; className?: string; textClassName?: string; priority?: boolean }) {
  const { t } = useLanguage();
  const content = (
    <>
      <BrandMark size={size} priority={priority} />
      <span className={`font-extrabold tracking-tight ${textClassName}`}>GigsBook</span>
    </>
  );
  const cls = `inline-flex items-center gap-2.5 ${className}`;
  if (!href) return <span className={cls}>{content}</span>;
  return <Link prefetch href={href} aria-label={t.brand.homeLabel} className={`${cls} rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`}>{content}</Link>;
}
