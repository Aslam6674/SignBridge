'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { LiveKitRoom, VideoConference } from '@livekit/components-react';
import '@livekit/components-styles';
import { Link, useRouter } from '@/i18n/navigation';

export default function CallRoom({ contactId }: { contactId: string }) {
  const t = useTranslations('call');
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/livekit-token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contactId }),
        });
        if (!res.ok) throw new Error(String(res.status));
        const { token } = await res.json();
        if (!cancelled) setToken(token);
      } catch (e) {
        console.error(e);
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [contactId]);

  if (failed) {
    return (
      <main className="mx-auto max-w-md p-6">
        <p role="alert" className="mb-4 rounded-lg border-2 border-red-700 bg-red-50 p-3 text-lg text-red-900">
          {t('failed')}
        </p>
        <Link href="/contacts" className="text-lg font-semibold text-blue-800 underline">
          {t('back')}
        </Link>
      </main>
    );
  }

  if (!token) {
    return (
      <main className="mx-auto max-w-md p-6">
        <p role="status" className="text-xl">{t('connecting')}</p>
      </main>
    );
  }

  return (
    <div data-lk-theme="default" style={{ height: '100dvh' }}>
      <LiveKitRoom
        serverUrl={process.env.NEXT_PUBLIC_LIVEKIT_URL}
        token={token}
        connect
        video
        audio
        onDisconnected={() => router.replace('/contacts')}
      >
        <VideoConference />
      </LiveKitRoom>
    </div>
  );
}