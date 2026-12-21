// src/app/(app)/template.tsx - membungkus tiap halaman aplikasi; template dibuat ulang
// setiap pindah halaman, jadi animasi masuk (.page-enter) berjalan di tiap perpindahan section.
import type { ReactNode } from 'react';

export default function AppTemplate({ children }: { children: ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
