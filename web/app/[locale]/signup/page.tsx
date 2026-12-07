import { getTranslations, setRequestLocale } from 'next-intl/server';
import AuthForm from '@/components/AuthForm';
import LanguageSwitcher from '@/components/LanguageSwitcher';

export default async function SignupPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('auth');

  return (
    <main className="mx-auto max-w-md p-6">
      <div className="mb-8"><LanguageSwitcher /></div>
      <h1 className="mb-6 text-3xl font-bold">{t('signupTitle')}</h1>
      <AuthForm mode="signup" />
    </main>
  );
}