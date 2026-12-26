import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import LanguageSwitcher from '@/components/LanguageSwitcher';

type Section = { h: string; p: string };

// Change this date whenever you change the text
const UPDATED = '2026-12-25';

export default async function LegalPage({
  locale,
  kind,
}: {
  locale: string;
  kind: 'privacy' | 'terms';
}) {
  const t = await getTranslations({ locale, namespace: 'legal' });
  const c = await getTranslations({ locale, namespace: 'account' });
  const sections = t.raw(kind) as Section[];
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(
    new Date(UPDATED)
  );
  const email = process.env.NEXT_PUBLIC_CONTACT_EMAIL;

  return (
    <main id="main" className="mx-auto max-w-3xl p-6">
      <header className="mb-8">
        <LanguageSwitcher />
      </header>
      <h1 className="mb-2 text-3xl font-bold">{t(`${kind}Title`)}</h1>
      <p className="mb-8 text-lg text-gray-700">{t('updated', { date })}</p>

      {sections.map((s) => (
        <section key={s.h} className="mb-6">
          <h2 className="mb-2 text-2xl font-bold">{s.h}</h2>
          <p className="text-xl leading-relaxed">{s.p}</p>
        </section>
      ))}

      {email && (
        <p className="mt-8 text-xl">
          {t('contact', { email })}
        </p>
      )}

      <p className="mt-8 text-lg">
        <Link href="/" className="font-semibold text-blue-800 underline">
          {c('back')}
        </Link>
      </p>
    </main>
  );
}