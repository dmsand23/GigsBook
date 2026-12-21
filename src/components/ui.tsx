'use client';
// src/components/ui.tsx - komponen dasar yang dipakai ulang di semua halaman.
import { Brand } from '@/components/brand';
import { useLanguage } from '@/lib/i18n';
import {
  useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';

const variants = {
  primary: 'bg-accent text-white hover:opacity-90',
  secondary: 'border border-border bg-surface text-fg hover:bg-accent-soft',
  danger: 'bg-red-700 text-white hover:opacity-90',
  ghost: 'text-muted hover:bg-accent-soft hover:text-fg',
};

export function Button({
  variant = 'primary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof variants }) {
  return (
    <button
      type="button"
      className={`inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-[15px] font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60 ${variants[variant]} ${className}`}
      {...props}
    />
  );
}

/** Matikan autofill browser (alamat/kartu/password) untuk kolom isian biasa TANPA memakai `autocomplete="off"`.
 *  Nilai "off" dipetakan Chromium ke flag "tanpa saran" di keyboard, sehingga strip Gboard kosong dan hanya
 *  menampilkan ikon autofill (kunci/kartu/pin). Token tak dikenal ("nope") membuat Chrome tidak mengisi otomatis
 *  tetapi prediksi kata keyboard tetap jalan. `name` acak mencegah tebakan autofill dari nama kolom. */
function useNoAutofill(): Record<string, string | boolean> {
  const rid = useId().replace(/[^a-zA-Z0-9]/g, '');
  return {
    autoComplete: 'nope',
    name: `gb-${rid}`,
    'data-lpignore': 'true',
    'data-1p-ignore': true,
    'data-bwignore': 'true',
    'data-form-type': 'other',
  };
}

export function Field({
  label, hint, error, className = '', ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string; error?: string }) {
  const id = useId();
  const noAutofill = useNoAutofill();
  const plainText = props.autoComplete === undefined && (props.type === undefined || ['text', 'search', 'tel', 'url', 'number'].includes(props.type));
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <input
        id={id}
        {...(plainText ? noAutofill : {})}
        aria-invalid={error ? true : undefined}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className={`h-11 rounded-xl border border-border bg-surface px-3 text-[15px] placeholder:text-muted focus-visible:outline-2 focus-visible:outline-accent ${className}`}
        {...props}
      />
      {hint && <p id={`${id}-hint`} className="text-xs text-muted">{hint}</p>}
      {error && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}

const tones = {
  error: 'border-red-500/40 bg-red-500/10 text-red-800 dark:text-red-300',
  info: 'border-border bg-accent-soft text-fg',
  success: 'border-green-600/40 bg-green-600/10 text-green-900 dark:text-green-300',
  warning: 'border-amber-600/40 bg-amber-500/10 text-amber-900 dark:text-amber-300',
};

export function Alert({ tone = 'info', children }: { tone?: keyof typeof tones; children: ReactNode }) {
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`rounded-xl border px-4 py-3 text-sm ${tones[tone]}`}>
      {children}
    </div>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl border border-border bg-surface p-5 lg:p-6 ${className}`}>{children}</div>;
}

export function Spinner({ label }: { label?: string }) {
  const { t } = useLanguage();
  return (
    <div role="status" className="flex items-center gap-3 text-sm text-muted">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-border border-t-accent" />
      {label ?? t.common.loading}
    </div>
  );
}

export function AuthCard({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-8 flex justify-center"><Brand size={48} href={null} textClassName="text-2xl" priority /></div>
        <Card className="flex flex-col gap-5 p-6 sm:p-8">
          <div>
            <h1 className="text-2xl font-extrabold">{title}</h1>
            {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
          </div>
          {children}
        </Card>
        {footer && <div className="mt-4 text-center text-sm text-muted">{footer}</div>}
      </div>
    </main>
  );
}

const control = 'w-full rounded-xl border border-border bg-surface px-3 text-[15px] placeholder:text-muted focus-visible:outline-2 focus-visible:outline-accent';

/** Input tanpa label terlihat: WAJIB beri aria-label. */
export function Input({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  const noAutofill = useNoAutofill();
  return <input {...noAutofill} className={`h-11 ${control} ${className}`} {...props} />;
}
export function Select({ className = '', ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={`h-11 ${control} ${className}`} {...props} />;
}
export function Textarea({ className = '', ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const noAutofill = useNoAutofill();
  return <textarea {...noAutofill} className={`min-h-24 py-2 ${control} ${className}`} {...props} />;
}
/** Label yang membungkus kontrol (asosiasi implisit). */
export function Labeled({ label, hint, children, className = '' }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={`flex flex-col gap-1.5 text-sm font-medium ${className}`}>
      {label}
      {children}
      {hint && <span className="text-xs font-normal text-muted">{hint}</span>}
    </label>
  );
}
