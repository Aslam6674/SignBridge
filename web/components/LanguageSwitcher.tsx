'use client';

import { useLocale, useTranslations } from 'next-intl';
import { usePathname, useRouter } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';

export default function LanguageSwitcher() {
  const locale = useLocale();
  const t = useTranslations('language');
  const router = useRouter();
  const pathname = usePathname();

  return (
    <div role="group" aria-label={t('label')} className="flex gap-2">
      {routing.locales.map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          aria-pressed={l === locale}
          onClick={() => router.replace(pathname, { locale: l })}
          className={`min-h-12 min-w-12 rounded-lg border-2 px-4 text-lg font-medium ${
            l === locale
              ? 'border-blue-700 bg-blue-700 text-white'
              : 'border-gray-400 bg-white text-gray-900 hover:bg-gray-100'
          }`}
        >
          {t(l)}
        </button>
      ))}
    </div>
  );
}