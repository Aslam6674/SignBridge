'use client';

import { useTranslations } from 'next-intl';
import { useConnectionState } from '@livekit/components-react';
import { ConnectionState } from 'livekit-client';

export default function ConnectionBanner() {
  const t = useTranslations('call');
  const state = useConnectionState();

  if (state === ConnectionState.Connected) return null;

  return (
    <p
      role="status"
      className="fixed inset-x-0 top-0 z-60 bg-yellow-300 p-3 text-center text-xl font-bold text-gray-900"
    >
      {state === ConnectionState.Connecting ? t('connecting') : t('reconnecting')}
    </p>
  );
}