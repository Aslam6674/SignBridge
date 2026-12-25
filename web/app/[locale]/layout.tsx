import type { Metadata } from 'next';
import { NextIntlClientProvider, hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import { setRequestLocale, getTranslations } from 'next-intl/server';
import {
  Noto_Sans,
  Noto_Sans_Devanagari,
  Noto_Sans_Telugu,
} from 'next/font/google';
import { routing } from '@/i18n/routing';
import GlobalIncomingCall from '@/components/GlobalIncomingCall';
import '../globals.css';

const latin = Noto_Sans({
  subsets: ['latin'],
  variable: '--font-latin',
  display: 'swap',
});
const devanagari = Noto_Sans_Devanagari({
  subsets: ['devanagari', 'latin'],
  variable: '--font-devanagari',
  display: 'swap',
});
const telugu = Noto_Sans_Telugu({
  subsets: ['telugu', 'latin'],
  variable: '--font-telugu',
  display: 'swap',
});

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'home' });
  return { title: `SignBridge — ${t('title')}` };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const c = await getTranslations({ locale, namespace: 'common' });

  return (
    <html
      lang={locale}
      className={`${latin.variable} ${devanagari.variable} ${telugu.variable}`}
    >
      <body>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-100 focus:rounded-lg focus:bg-white focus:p-3 focus:text-lg focus:font-semibold focus:text-gray-900">
          {c('skip')}
        </a>

        <NextIntlClientProvider>
          {children}
          <GlobalIncomingCall />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}