// src/app/layout.tsx
import type { Metadata, Viewport } from 'next';
import { cookies, headers } from 'next/headers';
import { Bricolage_Grotesque } from 'next/font/google';
import './globals.css';
import { SessionProvider } from '@/components/providers/session-provider';
import { LanguageProvider } from '@/lib/i18n';
import { DICTIONARIES, LANGUAGE_COOKIE, isLanguage, type Language } from '@/lib/i18n/dictionaries';
import { SETTINGS_BOOT_SCRIPT } from '@/lib/settings';

// Bricolage Grotesque = font variabel (sumbu bobot 200-800), jadi satu berkas melayani semua ketebalan.
// next/font mengunduhnya saat build lalu menyajikannya dari domain sendiri (cocok dengan CSP font-src 'self').
const bricolage = Bricolage_Grotesque({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-bricolage',
  display: 'swap',
  fallback: ['ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'Helvetica Neue', 'Arial', 'sans-serif'],
});

const SITE_TITLE = 'GigsBook – Music Event Recap';

// Domain produksi Vercel (otomatis tersedia saat build di Vercel) agar URL gambar OG absolut.
const siteUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL
  ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  : 'http://localhost:3000';

async function siteLanguage(): Promise<Language> {
  const value = (await cookies()).get(LANGUAGE_COOKIE)?.value;
  return isLanguage(value) ? value : 'id';
}

export async function generateMetadata(): Promise<Metadata> {
  const description = DICTIONARIES[await siteLanguage()].meta.description;
  return {
    metadataBase: new URL(siteUrl),
    applicationName: 'GigsBook',
    title: { default: SITE_TITLE, template: '%s · GigsBook' },
    description,
    icons: { icon: [{ url: '/favicon.png', type: 'image/png' }], apple: [{ url: '/favicon.png', type: 'image/png' }] },
    openGraph: {
      type: 'website',
      siteName: 'GigsBook',
      title: SITE_TITLE,
      description,
      images: [{ url: '/logo.png', width: 1920, height: 1920, alt: 'GigsBook' }],
    },
    twitter: { card: 'summary', title: SITE_TITLE, description, images: ['/logo.png'] },
  };
}
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const language = await siteLanguage();
  const nonce = (await headers()).get('x-nonce') ?? undefined; // diisi middleware di produksi (CSP ber-nonce)
  return (
    <html lang={language} className={bricolage.variable} suppressHydrationWarning>
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: SETTINGS_BOOT_SCRIPT }} />
      </head>
      <body className="bg-bg font-sans text-fg antialiased">
        <LanguageProvider initialLanguage={language}><SessionProvider>{children}</SessionProvider></LanguageProvider>
      </body>
    </html>
  );
}
