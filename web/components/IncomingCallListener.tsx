'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { createClient } from '@/lib/supabase/client';

type CallRow = {
  id: string;
  contact_id: string;
  caller: string;
  status: string;
  created_at: string;
};
type Incoming = { id: string; contactId: string; callerName: string };

const RING_SECONDS = 30;

export default function IncomingCallListener({ userId }: { userId: string }) {
  const t = useTranslations('call');
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [incoming, setIncoming] = useState<Incoming | null>(null);

  const show = useCallback(
    async (row: CallRow) => {
      if (row.status !== 'ringing') return;
      const { data } = await supabase
        .from('profiles')
        .select('display_name')
        .eq('id', row.caller)
        .single();
      setIncoming({
        id: row.id,
        contactId: row.contact_id,
        callerName: data?.display_name ?? '',
      });
    },
    [supabase]
  );

  // Listen for new rings, and for the caller cancelling
  useEffect(() => {
    const channel = supabase
      .channel(`incoming-${userId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'calls', filter: `callee=eq.${userId}` },
        (payload) => show(payload.new as CallRow)
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'calls', filter: `callee=eq.${userId}` },
        (payload) => {
          const row = payload.new as CallRow;
          setIncoming((cur) =>
            cur && cur.id === row.id && row.status !== 'ringing' ? null : cur
          );
        }
      )
      .subscribe();

    // A call that started just before this page loaded
    supabase
      .from('calls')
      .select('id, contact_id, caller, status, created_at')
      .eq('callee', userId)
      .eq('status', 'ringing')
      .gt('created_at', new Date(Date.now() - RING_SECONDS * 1000).toISOString())
      .order('created_at', { ascending: false })
      .limit(1)
      .then(({ data }) => {
        if (data?.[0]) show(data[0] as CallRow);
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, userId, show]);

  // Give up after 30 seconds (the caller marks it missed on their side)
  useEffect(() => {
    if (!incoming) return;
    const timer = setTimeout(() => setIncoming(null), RING_SECONDS * 1000);
    return () => clearTimeout(timer);
  }, [incoming]);

  // Tab title flash and phone vibration while ringing
  useEffect(() => {
    if (!incoming) return;
    const original = document.title;
    let on = true;
    const titleTimer = setInterval(() => {
      document.title = on ? `📞 ${incoming.callerName}` : original;
      on = !on;
    }, 1000);
    const vibrate = () => navigator.vibrate?.([400, 200, 400]);
    vibrate();
    const vibrateTimer = setInterval(vibrate, 2000);
    return () => {
      clearInterval(titleTimer);
      clearInterval(vibrateTimer);
      document.title = original;
      navigator.vibrate?.(0);
    };
  }, [incoming]);

  async function answer() {
    if (!incoming) return;
    const { data, error } = await supabase
      .from('calls')
      .update({ status: 'accepted' })
      .eq('id', incoming.id)
      .eq('status', 'ringing')
      .select('id');
    const contactId = incoming.contactId;
    setIncoming(null);
    // No rows updated means the caller already cancelled
    if (!error && data && data.length > 0) {
      router.push(`/call/${contactId}`);
    }
  }

  async function decline() {
    if (!incoming) return;
    await supabase
      .from('calls')
      .update({ status: 'declined' })
      .eq('id', incoming.id)
      .eq('status', 'ringing');
    setIncoming(null);
  }

  if (!incoming) return null;

  return (
    <div className="call-flash fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="incoming-title"
        className="w-full max-w-md rounded-2xl bg-white p-8 text-center text-gray-900 shadow-xl"
      >
        <p id="incoming-title" role="alert" className="mb-8 text-3xl font-bold">
          {t('incoming', { name: incoming.callerName })}
        </p>
        <div className="flex flex-col gap-3">
          <button
            autoFocus
            onClick={answer}
            className="min-h-16 rounded-lg bg-green-700 px-6 text-2xl font-bold text-white"
          >
            {t('answer')}
          </button>
          <button
            onClick={decline}
            className="min-h-16 rounded-lg border-2 border-gray-800 bg-white px-6 text-2xl font-bold text-gray-900"
          >
            {t('declineCall')}
          </button>
        </div>
      </div>
    </div>
  );
}