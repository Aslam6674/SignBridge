import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { redirect } from '@/i18n/navigation';
import { createClient } from '@/lib/supabase/server';
import LanguageSwitcher from '@/components/LanguageSwitcher';
import CollectClient from '@/components/CollectClient';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'collect' });
  return { title: `${t('title')} | SignBridge` };
}

export default async function CollectPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('collect');

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect({ href: '/login', locale });

  return (
    <main id="main" className="mx-auto max-w-3xl p-6">
      <header className="mb-6">
        <LanguageSwitcher />
      </header>
      <h1 className="mb-3 text-3xl font-bold">{t('title')}</h1>
      <p className="mb-8 text-xl text-gray-700">{t('intro')}</p>
      <CollectClient userId={user!.id} />
    </main>
  );
}