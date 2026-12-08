'use client';

import { useTranslations } from 'next-intl';

export default function Error({ reset }: { error: Error; reset: () => void }) {
  const t = useTranslations('common');
  return (
    <main className="mx-auto max-w-md p-6">
      <p role="alert" className="mb-4 text-xl">{t('error')}</p>
      <button
        onClick={reset}
        className="min-h-12 rounded-lg bg-blue-700 px-4 text-lg font-semibold text-white"
      >
        {t('retry')}
      </button>
    </main>
  );
}