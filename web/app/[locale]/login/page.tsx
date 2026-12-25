import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import AuthForm from '@/components/AuthForm';
import LanguageSwitcher from '@/components/LanguageSwitcher';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'auth' });
  return { title: `${t('loginTitle')} | SignBridge` };
}

export default async function LoginPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('auth');

  return (
    <main id="main" className="mx-auto max-w-md p-6">
      <div className="mb-8">
        <LanguageSwitcher />
      </div>
      <h1 className="mb-6 text-3xl font-bold">{t('loginTitle')}</h1>
      <AuthForm mode="login" />
    </main>
  );
}