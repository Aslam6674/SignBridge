'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { createClient } from '@/lib/supabase/client';

export default function AuthForm({ mode }: { mode: 'login' | 'signup' }) {
  const t = useTranslations('auth');
  const l = useTranslations('language');
  const locale = useLocale();
  const router = useRouter();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [lang, setLang] = useState(locale);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);

    const supabase = createClient();

    if (mode === 'signup') {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { display_name: name.trim(), preferred_lang: lang } },
      });
      if (error) {
        console.error(error.message);
        setError(t('signupFailed'));
      } else if (data.session) {
        router.replace('/contacts');
        router.refresh();
      } else {
        setInfo(t('checkEmail'));
      }
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        console.error(error.message);
        setError(t('invalidCredentials'));
      } else {
        router.replace('/contacts');
        router.refresh();
      }
    }
    setLoading(false);
  }

  const input =
    'mt-1 block min-h-12 w-full rounded-lg border-2 border-gray-500 px-3 text-lg';

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {mode === 'signup' && (
        <div>
          <label htmlFor="name" className="text-lg font-medium">
            {t('displayName')}
          </label>
          <input
            id="name" required autoComplete="name" className={input}
            value={name} onChange={(e) => setName(e.target.value)}
          />
        </div>
      )}

      <div>
        <label htmlFor="email" className="text-lg font-medium">{t('email')}</label>
        <input
          id="email" type="email" required autoComplete="email" className={input}
          value={email} onChange={(e) => setEmail(e.target.value)}
        />
      </div>

      <div>
        <label htmlFor="password" className="text-lg font-medium">{t('password')}</label>
        <input
          id="password" type="password" required minLength={8}
          autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
          className={input}
          value={password} onChange={(e) => setPassword(e.target.value)}
        />
        {mode === 'signup' && (
          <p className="mt-1 text-gray-700">{t('passwordHint')}</p>
        )}
      </div>

      {mode === 'signup' && (
        <div>
          <label htmlFor="lang" className="text-lg font-medium">{t('yourLanguage')}</label>
          <select
            id="lang" className={input}
            value={lang} onChange={(e) => setLang(e.target.value)}
          >
            {routing.locales.map((code) => (
              <option key={code} value={code} lang={code}>{l(code)}</option>
            ))}
          </select>
        </div>
      )}

      {error && (
        <p role="alert" className="rounded-lg border-2 border-red-700 bg-red-50 p-3 text-lg text-red-900">
          {error}
        </p>
      )}
      {info && (
        <p role="status" className="rounded-lg border-2 border-green-700 bg-green-50 p-3 text-lg text-green-900">
          {info}
        </p>
      )}

      <button
        type="submit" disabled={loading}
        className="min-h-12 w-full rounded-lg bg-blue-700 px-4 text-lg font-semibold text-white disabled:opacity-60"
      >
        {loading ? '…' : mode === 'signup' ? t('signup') : t('login')}
      </button>

      <p className="text-lg">
        {mode === 'signup' ? t('haveAccount') : t('noAccount')}{' '}
        <Link
          href={mode === 'signup' ? '/login' : '/signup'}
          className="font-semibold text-blue-800 underline"
        >
          {mode === 'signup' ? t('login') : t('signup')}
        </Link>
      </p>
    </form>
  );
}