import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import LanguageSwitcher from '@/components/LanguageSwitcher';

export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('home');
  const c = await getTranslations('common');
  const a = await getTranslations('auth');
  const l = await getTranslations('legal');

  return (
    <main id="main" className="mx-auto max-w-3xl p-6">
      <header className="mb-10 flex flex-wrap items-center justify-between gap-4">
        <span className="text-2xl font-bold">{c('appName')}</span>
        <LanguageSwitcher />
      </header>

      <h1 className="mb-4 text-4xl font-bold leading-tight">{t('title')}</h1>
      <p className="text-xl leading-relaxed text-gray-700">{t('subtitle')}</p>

      <p
        role="note"
        className="mt-6 rounded-lg border-2 border-yellow-600 bg-yellow-50 p-4 text-lg text-gray-900"
      >
        {t('beta')}
      </p>

      <div className="mt-8 flex flex-wrap gap-4">
        <Link
          href="/signup"
          className="min-h-12 rounded-lg bg-blue-700 px-6 py-3 text-lg font-semibold text-white"
        >
          {a('signup')}
        </Link>
        <Link
          href="/login"
          className="min-h-12 rounded-lg border-2 border-blue-700 px-6 py-3 text-lg font-semibold text-blue-800"
        >
          {a('login')}
        </Link>
      </div>

      <footer className="mt-16 flex flex-wrap gap-6 text-lg">
        <Link href="/privacy" className="font-semibold text-blue-800 underline">
          {l('privacyTitle')}
        </Link>
        <Link href="/terms" className="font-semibold text-blue-800 underline">
          {l('termsTitle')}
        </Link>
      </footer>
    </main>
  );
}