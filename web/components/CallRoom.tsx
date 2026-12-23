'use client';
import SignSender from '@/components/SignSender';
import SignReceiver from '@/components/SignReceiver';
import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { LiveKitRoom, VideoConference } from '@livekit/components-react';
import '@livekit/components-styles';
import { VideoPresets, type RoomOptions } from 'livekit-client';
import { Link, useRouter } from '@/i18n/navigation';
import { createClient } from '@/lib/supabase/client';
import CallExtras from '@/components/CallExtras';
import ConnectionBanner from '@/components/ConnectionBanner';

type Phase = 'ringing' | 'joining' | 'declined' | 'missed' | 'failed';
const RING_SECONDS = 30;

// Must live outside the component: a new object on every render
// would make LiveKit reconnect
const ROOM_OPTIONS: RoomOptions = {
  videoCaptureDefaults: { resolution: VideoPresets.h720 },
  publishDefaults: {
    videoEncoding: { maxBitrate: 1_500_000, maxFramerate: 30 },
  },
};

export default function CallRoom({
  contactId,
  callId,
}: {
  contactId: string;
  callId?: string;
}) {
  const t = useTranslations('call');
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  // Callers wait for an answer; people answering join straight away
  const [phase, setPhase] = useState<Phase>(callId ? 'ringing' : 'joining');
  const [otherName, setOtherName] = useState('');
  const [token, setToken] = useState<string | null>(null);

  // Caller: wait for the other person to answer, decline or time out
  useEffect(() => {
    if (!callId) return;
    let done = false;

    const apply = (status: string) => {
      if (done) return;
      if (status === 'accepted') {
        done = true;
        setPhase('joining');
      } else if (status === 'declined') {
        done = true;
        setPhase('declined');
      } else if (status === 'missed') {
        done = true;
        setPhase('missed');
      }
    };

    const channel = supabase
      .channel(`call-${callId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'calls',
          filter: `id=eq.${callId}`,
        },
        (payload) => apply((payload.new as { status: string }).status)
      )
      .subscribe();

    // The name, plus the status in case it changed before we subscribed
    supabase
      .from('calls')
      .select('status, callee_profile:profiles!calls_callee_fkey(display_name)')
      .eq('id', callId)
      .single()
      .then(({ data }) => {
        if (!data) return;
        const row = data as unknown as {
          status: string;
          callee_profile: { display_name: string } | null;
        };
        setOtherName(row.callee_profile?.display_name ?? '');
        apply(row.status);
      });

    // Nobody answered: mark it missed, then trust whatever the database says
    const timer = setTimeout(async () => {
      await supabase
        .from('calls')
        .update({ status: 'missed' })
        .eq('id', callId)
        .eq('status', 'ringing');
      const { data } = await supabase
        .from('calls')
        .select('status')
        .eq('id', callId)
        .single();
      apply(data?.status ?? 'missed');
    }, RING_SECONDS * 1000);

    return () => {
      done = true;
      clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [callId, supabase]);

  // Everyone: get a LiveKit token once it's time to join
  useEffect(() => {
    if (phase !== 'joining') return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/livekit-token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contactId }),
        });
        if (!res.ok) throw new Error(String(res.status));
        const data = await res.json();
        if (!cancelled) setToken(data.token);
      } catch (e) {
        console.error(e);
        if (!cancelled) setPhase('failed');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [phase, contactId]);

  async function cancelCall() {
    if (callId) {
      await supabase
        .from('calls')
        .update({ status: 'cancelled' })
        .eq('id', callId)
        .eq('status', 'ringing');
    }
    router.replace('/contacts');
  }

  if (phase === 'ringing') {
    return (
      <main className="mx-auto max-w-md p-6 text-center">
        <div
          aria-hidden="true"
          className="mx-auto mb-8 mt-12 h-24 w-24 rounded-full bg-blue-700 motion-safe:animate-pulse"
        />
        <p role="status" className="mb-8 text-3xl font-bold">
          {t('callingName', { name: otherName })}
        </p>
        <button
          onClick={cancelCall}
          className="min-h-14 rounded-lg border-2 border-gray-800 px-8 text-xl font-semibold"
        >
          {t('cancelCall')}
        </button>
      </main>
    );
  }

  if (phase === 'declined' || phase === 'missed' || phase === 'failed') {
    const text =
      phase === 'declined'
        ? t('declined', { name: otherName })
        : phase === 'missed'
          ? t('missed', { name: otherName })
          : t('failed');
    return (
      <main className="mx-auto max-w-md p-6">
        <p
          role="alert"
          className="mb-4 rounded-lg border-2 border-red-700 bg-red-50 p-3 text-lg text-red-900"
        >
          {text}
        </p>
        <Link
          href="/contacts"
          className="text-lg font-semibold text-blue-800 underline"
        >
          {t('back')}
        </Link>
      </main>
    );
  }

  if (!token) {
    return (
      <main className="mx-auto max-w-md p-6">
        <p role="status" className="text-xl">
          {t('connecting')}
        </p>
      </main>
    );
  }

  return (
    <div data-lk-theme="default" style={{ height: '100dvh' }}>
      <LiveKitRoom
        serverUrl={process.env.NEXT_PUBLIC_LIVEKIT_URL}
        token={token}
        options={ROOM_OPTIONS}
        connect
        video
        audio
        onError={(e) => console.error('LiveKit error:', e)}
        onMediaDeviceFailure={(e) => console.warn('Media device problem:', e)}
        onDisconnected={() => router.replace('/contacts')}
      >
        <ConnectionBanner />
        <VideoConference />
        <CallExtras />
        <SignSender />
        <SignReceiver />
      </LiveKitRoom>
    </div>
  );
}