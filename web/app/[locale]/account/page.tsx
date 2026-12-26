import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { redirect, Link } from '@/i18n/navigation';
import { createClient } from '@/lib/supabase/server';
import LanguageSwitcher from '@/components/LanguageSwitcher';
import DeleteAccount from '@/components/DeleteAccount';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'account' });
  return { title: `${t('title')} | SignBridge` };
}

export default async function AccountPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('account');
  const c = await getTranslations('collect');
  const l = await getTranslations('legal');

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !user.email) redirect({ href: '/login', locale });

  const link = 'text-lg font-semibold text-blue-800 underline';

  return (
    <main id="main" className="mx-auto max-w-3xl p-6">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <LanguageSwitcher />
        <Link href="/contacts" className={link}>
          {t('back')}
        </Link>
      </header>

      <h1 className="mb-2 text-3xl font-bold">{t('title')}</h1>
      <p className="mb-6 text-xl text-gray-700">{user!.email}</p>

      <ul className="space-y-3">
        <li>
          <Link href="/collect" className={link}>
            {c('title')}
          </Link>
        </li>
        <li>
          <Link href="/privacy" className={link}>
            {l('privacyTitle')}
          </Link>
        </li>
        <li>
          <Link href="/terms" className={link}>
            {l('termsTitle')}
          </Link>
        </li>
      </ul>

      <DeleteAccount email={user!.email!} />
    </main>
  );
}