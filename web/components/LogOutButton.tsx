'use client';

import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { createClient } from '@/lib/supabase/client';

export default function LogoutButton() {
  const t = useTranslations('auth');
  const router = useRouter();

  async function logout() {
    await createClient().auth.signOut();
    router.replace('/login');
    router.refresh();
  }

  return (
    <button
      type="button" onClick={logout}
      className="min-h-12 rounded-lg border-2 border-gray-700 px-4 text-lg font-medium"
    >
      {t('logout')}
    </button>
  );
}