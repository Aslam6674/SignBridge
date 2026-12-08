'use client';

import { useTranslations } from 'next-intl';

export default function Loading() {
  const t = useTranslations('common');
  return (
    <main className="mx-auto max-w-md p-6">
      <p role="status" className="text-xl">{t('loading')}</p>
    </main>
  );
}