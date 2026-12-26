'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { createClient } from '@/lib/supabase/client';

export default function DeleteAccount({ email }: { email: string }) {
  const t = useTranslations('account');
  const router = useRouter();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const matches = typed.trim().toLowerCase() === email.toLowerCase();

  async function remove() {
    if (!matches || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const res = await fetch('/api/account/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: typed.trim() }),
      });
      if (!res.ok) throw new Error(String(res.status));
      await createClient().auth.signOut({ scope: 'local' });
      router.replace('/');
      router.refresh();
    } catch (e) {
      console.error(e);
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="delete-title"
      className="mt-10 rounded-lg border-2 border-red-700 p-5"
    >
      <h2 id="delete-title" className="mb-2 text-2xl font-bold">
        {t('deleteTitle')}
      </h2>
      <p className="mb-4 text-lg">{t('deleteText')}</p>

      <label htmlFor="confirm-email" className="block text-lg font-medium">
        {t('deleteConfirmLabel')}
      </label>
      <input
        id="confirm-email"
        type="email"
        autoComplete="off"
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        className="mb-4 mt-1 block min-h-12 w-full rounded-lg border-2 border-gray-500 px-3 text-lg"
      />

      {failed && (
        <p
          role="alert"
          className="mb-4 rounded-lg border-2 border-red-700 bg-red-50 p-3 text-lg text-red-900"
        >
          {t('deleteFailed')}
        </p>
      )}

      <button
        type="button"
        onClick={remove}
        disabled={!matches || busy}
        className="min-h-12 rounded-lg bg-red-700 px-5 text-lg font-semibold text-white disabled:opacity-50"
      >
        {busy ? t('deleting') : t('deleteButton')}
      </button>
    </section>
  );
}