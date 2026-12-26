import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { redirect, Link } from '@/i18n/navigation';
import { createClient } from '@/lib/supabase/server';
import LanguageSwitcher from '@/components/LanguageSwitcher';
import LogoutButton from '@/components/LogoutButton';
import ContactsManager from '@/components/ContactsManager';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'contacts' });
  return { title: `${t('title')} | SignBridge` };
}

export default async function ContactsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('contacts');
  const c = await getTranslations('collect');
  const a = await getTranslations('account');

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect({ href: '/login', locale });

  const { data: profile } = await supabase
    .from('profiles')
    .select('display_name')
    .eq('id', user!.id)
    .single();

  const link = 'text-lg font-semibold text-blue-800 underline';

  return (
    <main id="main" className="mx-auto max-w-3xl p-6">
      <header className="mb-10 flex flex-wrap items-center justify-between gap-4">
        <LanguageSwitcher />
        <LogoutButton />
      </header>
      <h1 className="mb-8 text-3xl font-bold">
        {t('welcome', { name: profile?.display_name ?? '' })}
      </h1>

      <p className="mb-3">
        <Link href="/collect" className={link}>
          {c('title')}
        </Link>
      </p>
      <p className="mb-6">
        <Link href="/account" className={link}>
          {a('title')}
        </Link>
      </p>

      <ContactsManager userId={user!.id} />
    </main>
  );
}